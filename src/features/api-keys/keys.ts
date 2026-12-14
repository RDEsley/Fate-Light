import { createHmac, randomBytes } from "node:crypto";

/**
 * Chaves de API por workspace (ADR-0040). Formato `flk_<prefixo>_<segredo>`: o prefixo (8
 * caracteres) aparece na lista para identificar a chave; o segredo (32 bytes em base64url) só
 * existe na resposta da criação. O banco guarda o HMAC-SHA256 da chave inteira com o pepper do
 * ambiente, então nem quem lê a tabela consegue testar candidatas sem o pepper.
 */

export const apiKeyScopes = ["reports:write"] as const;
export type ApiKeyScope = (typeof apiKeyScopes)[number];

/** Chaves ativas por workspace: o bastante para um agente e uma troca sem pressa. */
export const maxActiveApiKeys = 5;

const apiKeyPattern = /^(flk_[a-z0-9]{8})_[A-Za-z0-9_-]{43}$/;

export function generateApiKey() {
  const prefix = `flk_${randomBytes(4).toString("hex")}`;
  const secret = randomBytes(32).toString("base64url");
  return { key: `${prefix}_${secret}`, prefix };
}

export function hashApiKey(key: string, pepper: string) {
  return createHmac("sha256", pepper).update(key, "utf8").digest("hex");
}

/** Prefixo da chave bem formada; `null` para qualquer outra coisa. */
export function apiKeyPrefix(key: string) {
  return apiKeyPattern.exec(key)?.[1] ?? null;
}

/** Lê `Authorization: Bearer <chave>`. Formato errado é tratado como chave ausente. */
export function bearerApiKey(header: string | null) {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  if (!match) return null;
  return apiKeyPrefix(match[1]) ? match[1] : null;
}
