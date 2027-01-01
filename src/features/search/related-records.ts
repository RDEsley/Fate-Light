import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database.generated";

import { foldedSearchPattern, maximumIdsInFilter, textSearchOrFilter } from "./list-query";

export type RelatedRecords = {
  clientIds: string[];
  entityIds: string[];
  /** Alguma das consultas falhou: o resultado pode estar incompleto e a tela avisa. */
  failed: boolean;
  /** Produtos próprios com nome parecido: a receita deles também está em Cobranças. */
  productIds: string[];
  /** Mais clientes ou empresas que o teto do filtro: só os primeiros entraram. */
  truncated: boolean;
};

export const noRelatedRecords: RelatedRecords = {
  clientIds: [],
  entityIds: [],
  failed: false,
  productIds: [],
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
  // A busca sem acento vai em consultas à parte: se ela falhar, a busca pelo texto exato
  // continua de pé, e a tela só avisa que o resultado pode estar incompleto.
  const [clients, entities, foldedClients, foldedEntities, products] = await Promise.all([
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
    supabase
      .from("clients")
      .select("id")
      .eq("workspace_id", workspaceId)
      .ilike("search_text", foldedSearchPattern(query))
      .limit(maximumIdsInFilter + 1),
    supabase
      .from("client_entities")
      .select("id")
      .eq("workspace_id", workspaceId)
      .ilike("search_text", foldedSearchPattern(query))
      .limit(maximumIdsInFilter + 1),
    supabase
      .from("own_products")
      .select("id")
      .eq("workspace_id", workspaceId)
      .or(textSearchOrFilter(["name"], query))
      .limit(maximumIdsInFilter),
  ]);
  const ids = (...results: { data: { id: string }[] | null }[]) => [
    ...new Set(results.flatMap((result) => (result.data ?? []).map((row) => row.id))),
  ];
  const clientIds = ids(clients, foldedClients);
  const entityIds = ids(entities, foldedEntities);
  return {
    clientIds,
    entityIds,
    failed: Boolean(
      clients.error ||
      entities.error ||
      foldedClients.error ||
      foldedEntities.error ||
      products.error,
    ),
    productIds: ids(products),
    truncated: clientIds.length > maximumIdsInFilter || entityIds.length > maximumIdsInFilter,
  };
}
