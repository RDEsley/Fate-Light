import { z } from "zod";

import {
  apiError,
  apiJson,
  authenticateApiRequest,
  rpcErrorResponse,
} from "@/features/api-keys/http";
import { readBodyWithLimit } from "@/lib/http/read-body";
import { maxReportFileBytes, parseReportValue, toImportPayload } from "@/features/reports/schema";

export const dynamic = "force-dynamic";

const resultSchema = z.object({
  client_id: z.string().uuid(),
  periods: z.number().int(),
  report_id: z.string().uuid().nullable(),
  report_locked: z.boolean(),
});

/**
 * Importa um arquivo de relatório (o mesmo JSON da tela, formato 1 ou 2) no workspace da chave.
 * A gravação é a mesma da tela: tudo ou nada, e relatório já enviado não tem os textos trocados.
 */
export async function POST(request: Request) {
  const auth = authenticateApiRequest(request);
  if (!auth.ok) return auth.response;

  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) {
    return apiError(415, "unsupported_media_type", "Envie o corpo como application/json.");
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxReportFileBytes) {
    return apiError(413, "too_large", "O corpo passa de 256 KB.");
  }
  const body = await readBodyWithLimit(request, maxReportFileBytes);
  if (!body) return apiError(413, "too_large", "O corpo passa de 256 KB.");
  const text = new TextDecoder().decode(body);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return apiError(400, "invalid_json", "O corpo não é um JSON válido.");
  }
  const parsed = parseReportValue(raw);
  if (!parsed.success) {
    return apiError(422, "invalid_report", "O arquivo não segue o formato do relatório.", {
      issues: parsed.issues,
    });
  }

  const { data, error } = await auth.supabase.rpc("api_import_client_report", {
    p_key_hash: auth.keyHash,
    p_payload: toImportPayload(parsed.data, null),
  });
  if (error) return rpcErrorResponse(error);
  const result = resultSchema.safeParse(data);
  if (!result.success) return rpcErrorResponse(null);
  return apiJson(result.data, 201);
}
