import "server-only";

import { NextResponse } from "next/server";

import { getServerEnvironment } from "@/config/env/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

import { bearerApiKey, hashApiKey } from "./keys";

/**
 * Respostas da API pública: sempre JSON, nunca em cache, e erro só como `{ code, message }`,
 * sem texto do banco. As mensagens são para quem integra (o agente), em português.
 */
const noStore = { "Cache-Control": "no-store" };

export function apiJson(body: unknown, status = 200) {
  return NextResponse.json(body, { headers: noStore, status });
}

export function apiError(status: number, code: string, message: string, extra?: object) {
  return apiJson({ code, message, ...extra }, status);
}

/** SQLSTATE próprio das funções da API → resposta. O resto vira erro genérico. */
const rpcErrors: Record<string, [number, string, string]> = {
  FL401: [401, "unauthorized", "Chave de API inválida ou revogada."],
  FL404: [404, "not_found", "Cliente ou relatório não encontrado neste workspace."],
  FL409: [
    409,
    "cycle_mismatch",
    "O ciclo do arquivo não começa no dia de ciclo configurado para o cliente.",
  ],
  FL422: [422, "rejected", "O banco recusou os dados enviados."],
  FL429: [429, "rate_limited", "Limite de chamadas por hora atingido. Tente na próxima hora."],
};

export function rpcErrorResponse(error: { code?: string } | null) {
  const known = error?.code ? rpcErrors[error.code] : undefined;
  if (!known) return apiError(500, "internal_error", "Não foi possível concluir agora.");
  const [status, code, message] = known;
  return apiError(status, code, message);
}

/**
 * Autenticação comum às rotas: confere configuração e formato do Bearer e devolve o hash da
 * chave e o cliente do servidor. Quem valida a chave de verdade é o banco, a cada chamada.
 */
export function authenticateApiRequest(request: Request) {
  const { API_KEY_PEPPER } = getServerEnvironment();
  const supabase = createAdminSupabaseClient();
  if (!API_KEY_PEPPER || !supabase) {
    return {
      ok: false as const,
      response: apiError(503, "not_configured", "A API não está configurada neste ambiente."),
    };
  }
  const key = bearerApiKey(request.headers.get("authorization"));
  if (!key) {
    return {
      ok: false as const,
      response: apiError(401, "unauthorized", "Envie a chave em Authorization: Bearer <chave>."),
    };
  }
  return { keyHash: hashApiKey(key, API_KEY_PEPPER), ok: true as const, supabase };
}

/**
 * Lê o corpo até `limit` bytes. `content-length` é só declaração: um envio em partes não o traz,
 * e `request.text()` guardaria tudo na memória antes de qualquer conferência. Passou do limite,
 * a leitura para e devolve null.
 */
export async function readBodyWithLimit(request: Request, limit: number) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}
