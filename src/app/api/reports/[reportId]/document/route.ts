import { createHash, randomUUID } from "node:crypto";

import { z } from "zod";

import {
  apiError,
  apiJson,
  authenticateApiRequest,
  rpcErrorResponse,
} from "@/features/api-keys/http";
import { readBodyWithLimit } from "@/lib/http/read-body";
import { maxFiscalDocumentBytes } from "@/features/documents/fiscal-document";

export const dynamic = "force-dynamic";

const bucketName = "workspace-documents";
/** Folga para o envelope multipart; o PDF em si é conferido contra 4 MB. */
const maxBodyBytes = maxFiscalDocumentBytes + 64 * 1024;

const targetSchema = z.object({
  client_id: z.string().uuid(),
  next_version: z.number().int().min(1),
  workspace_id: z.string().uuid(),
});
const attachedSchema = z.object({
  document_id: z.string().uuid(),
  version: z.number().int().min(1),
});

/** Só PDF de verdade: tipo declarado e os bytes iniciais "%PDF-". */
async function readPdf(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) {
    return {
      ok: false as const,
      response: apiError(400, "missing_file", "Envie o PDF no campo file."),
    };
  }
  if (file.size > maxFiscalDocumentBytes) {
    return { ok: false as const, response: apiError(413, "too_large", "O PDF passa de 4 MB.") };
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  if (file.type !== "application/pdf" || bytes.subarray(0, 5).toString("latin1") !== "%PDF-") {
    return {
      ok: false as const,
      response: apiError(415, "not_pdf", "Envie um arquivo application/pdf."),
    };
  }
  return { bytes, ok: true as const };
}

/**
 * Anexa o PDF oficial do relatório (gerado pelo agente) como a próxima versão. O arquivo vai
 * para o bucket privado num caminho do workspace da chave; o banco confere o caminho e numera
 * a versão sob trava. Se o registro falhar, o arquivo enviado é apagado.
 */
export async function POST(request: Request, context: { params: Promise<{ reportId: string }> }) {
  const auth = authenticateApiRequest(request);
  if (!auth.ok) return auth.response;

  const reportId = z
    .string()
    .uuid()
    .safeParse((await context.params).reportId);
  if (!reportId.success) {
    return apiError(404, "not_found", "Cliente ou relatório não encontrado neste workspace.");
  }
  if (Number(request.headers.get("content-length") ?? 0) > maxBodyBytes) {
    return apiError(413, "too_large", "O PDF passa de 4 MB.");
  }
  // A chave e o relatório são conferidos antes de ler o corpo: sem chave válida, nada de 4 MB
  // vai para a memória.
  const { data: targetData, error: targetError } = await auth.supabase.rpc(
    "api_report_document_target",
    { p_key_hash: auth.keyHash, p_report_id: reportId.data },
  );
  if (targetError) return rpcErrorResponse(targetError);
  const target = targetSchema.safeParse(targetData);
  if (!target.success) return rpcErrorResponse(null);

  const body = await readBodyWithLimit(request, maxBodyBytes);
  if (!body) return apiError(413, "too_large", "O PDF passa de 4 MB.");
  let form: FormData;
  try {
    form = await new Response(body, {
      headers: { "content-type": request.headers.get("content-type") ?? "" },
    }).formData();
  } catch {
    return apiError(400, "invalid_body", "Envie o PDF como multipart/form-data no campo file.");
  }
  const pdf = await readPdf(form.get("file"));
  if (!pdf.ok) return pdf.response;

  const objectPath = `${target.data.workspace_id}/reports/${reportId.data}/${randomUUID()}/relatorio-v${target.data.next_version}.pdf`;
  const bucket = auth.supabase.storage.from(bucketName);
  const { error: uploadError } = await bucket.upload(objectPath, pdf.bytes, {
    cacheControl: "3600",
    contentType: "application/pdf",
    upsert: false,
  });
  if (uploadError) return apiError(502, "upload_failed", "Não foi possível guardar o PDF agora.");

  const { data, error } = await auth.supabase.rpc("api_attach_report_document", {
    p_checksum: createHash("sha256").update(pdf.bytes).digest("hex"),
    p_key_hash: auth.keyHash,
    p_object_path: objectPath,
    p_report_id: reportId.data,
    p_size_bytes: pdf.bytes.length,
  });
  const attached = attachedSchema.safeParse(data);
  if (error || !attached.success) {
    await bucket.remove([objectPath]);
    return rpcErrorResponse(error);
  }
  return apiJson({ report_id: reportId.data, ...attached.data }, 201);
}
