import "server-only";

import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { buildExpenseCategoryOptions } from "./expense-categories";

type WorkspaceContext = Awaited<ReturnType<typeof requireWorkspaceContext>>;

/**
 * Opções do campo de categoria: as padrão mais as criadas no workspace (ADR-0034). Se a consulta
 * falhar, o formulário segue com as padrão; a pessoa ainda pode digitar uma nova.
 */
export async function loadExpenseCategoryOptions({ supabase, workspaceId }: WorkspaceContext) {
  const { data } = await supabase
    .from("expense_categories")
    .select("id, name")
    .eq("workspace_id", workspaceId)
    .eq("active", true)
    .is("archived_at", null)
    .order("name")
    .limit(200);
  return buildExpenseCategoryOptions(data ?? []);
}
