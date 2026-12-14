"use server";

import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getServerEnvironment } from "@/config/env/server";
import { generateApiKey, hashApiKey, maxActiveApiKeys } from "@/features/api-keys/keys";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { rejectSubmission, type ActionState } from "@/lib/forms/action-state";

export type ApiKeyCreateState = ActionState & {
  /** A chave inteira, devolvida uma única vez, logo depois de criada. */
  created?: { key: string; name: string; prefix: string };
};

const guestMessage = "No modo visitante as configurações são somente leitura.";
const nameSchema = z.string().trim().min(2).max(60);
const identifierSchema = z.string().uuid();
const pagePath = "/configuracoes/api";

/**
 * Cria a chave e a devolve uma única vez. O banco guarda só o HMAC (ADR-0040); perder a chave
 * significa revogar e criar outra.
 */
export async function createApiKey(
  _state: ApiKeyCreateState,
  formData: FormData,
): Promise<ApiKeyCreateState> {
  const name = nameSchema.safeParse(String(formData.get("name") ?? ""));
  if (!name.success) {
    const message = "Dê um nome de 2 a 60 caracteres, como “Agente Google Ads”.";
    return rejectSubmission(formData, message, { name: message });
  }
  const context = await requireWorkspaceContext();
  if (context.guest) return rejectSubmission(formData, guestMessage);
  const { API_KEY_PEPPER } = getServerEnvironment();
  if (!API_KEY_PEPPER) {
    return rejectSubmission(formData, "A API ainda não está configurada neste ambiente.");
  }

  const { count, error: countError } = await context.supabase
    .from("api_keys")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", context.workspaceId)
    .is("revoked_at", null);
  if (countError) return rejectSubmission(formData, "Não foi possível criar a chave agora.");
  if ((count ?? 0) >= maxActiveApiKeys) {
    return rejectSubmission(
      formData,
      `Já há ${maxActiveApiKeys} chaves ativas. Revogue uma que não esteja em uso.`,
    );
  }

  // Prefixo repetido é raríssimo (8 caracteres aleatórios), mas é único no banco: tenta de novo.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const generated = generateApiKey();
    const { error } = await context.supabase.from("api_keys").insert({
      key_hash: hashApiKey(generated.key, API_KEY_PEPPER),
      name: name.data,
      prefix: generated.prefix,
      workspace_id: context.workspaceId,
    });
    if (!error) {
      revalidatePath(pagePath);
      return {
        created: { key: generated.key, name: name.data, prefix: generated.prefix },
        message: "Chave criada. Copie agora: ela não aparece de novo.",
        status: "success",
      };
    }
    if (error.code !== "23505") break;
  }
  return rejectSubmission(formData, "Não foi possível criar a chave agora.");
}

/** Revogação definitiva: a chave para de funcionar na hora e não volta (sem "Desfazer"). */
export async function revokeApiKey(formData: FormData) {
  const keyId = identifierSchema.safeParse(formData.get("keyId"));
  if (!keyId.success) redirect(`${pagePath}?status=invalid` as Route);
  const context = await requireWorkspaceContext();
  if (context.guest) redirect(`${pagePath}?status=guest` as Route);
  const { data, error } = await context.supabase
    .from("api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", keyId.data)
    .eq("workspace_id", context.workspaceId)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();
  revalidatePath(pagePath);
  redirect(`${pagePath}?status=${error || !data ? "revoke-error" : "revoked"}` as Route);
}
