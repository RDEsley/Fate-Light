import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

/**
 * Guarda das telas e ações de administração (ADR-0004 e ADR-0041). Quem não é administrador,
 * e o visitante, recebe "página não encontrada": a rota não confirma que existe. A resposta
 * vem do banco a cada requisição, então revogar tem efeito imediato.
 */
export const requirePlatformAdmin = cache(async function requirePlatformAdmin() {
  const context = await requireWorkspaceContext();
  if (context.guest) notFound();
  const { data, error } = await context.supabase.rpc("is_platform_admin");
  if (error || data !== true) notFound();
  return context;
});

/** Para o menu: decide se mostra o atalho, sem derrubar a página quando a consulta falha. */
export async function isPlatformAdmin(
  context: Awaited<ReturnType<typeof requireWorkspaceContext>>,
) {
  if (context.guest) return false;
  const { data, error } = await context.supabase.rpc("is_platform_admin");
  return !error && data === true;
}
