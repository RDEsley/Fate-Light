import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database.generated";

import { maximumIdsInFilter, textSearchOrFilter } from "./list-query";

export type RelatedRecords = {
  clientIds: string[];
  entityIds: string[];
  /** Alguma das consultas falhou: o resultado pode estar incompleto e a tela avisa. */
  failed: boolean;
  /** Mais clientes ou empresas que o teto do filtro: só os primeiros entraram. */
  truncated: boolean;
};

export const noRelatedRecords: RelatedRecords = {
  clientIds: [],
  entityIds: [],
  failed: false,
  truncated: false,
};

/**
 * Clientes e empresas/marcas cujo nome combina com a busca, para filtrar os registros
 * ligados a eles. Inclui arquivados de propósito: a despesa ou o domínio de um cliente
 * arquivado continua existindo e precisa ser encontrado pelo nome dele.
 */
export async function findRelatedRecords(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  query: string,
): Promise<RelatedRecords> {
  if (!query) return noRelatedRecords;
  const [clients, entities] = await Promise.all([
    supabase
      .from("clients")
      .select("id")
      .eq("workspace_id", workspaceId)
      .or(textSearchOrFilter(["name", "trade_name"], query))
      .limit(maximumIdsInFilter + 1),
    supabase
      .from("client_entities")
      .select("id")
      .eq("workspace_id", workspaceId)
      .or(textSearchOrFilter(["display_name", "legal_name"], query))
      .limit(maximumIdsInFilter + 1),
  ]);
  const clientIds = (clients.data ?? []).map((row) => row.id);
  const entityIds = (entities.data ?? []).map((row) => row.id);
  return {
    clientIds,
    entityIds,
    failed: Boolean(clients.error || entities.error),
    truncated: clientIds.length > maximumIdsInFilter || entityIds.length > maximumIdsInFilter,
  };
}
