import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import type { RelatedRecords } from "@/features/search/related-records";
import { appendIdInFilter, textSearchParts } from "@/features/search/list-query";

import { domainExpiringLimit, type DomainState } from "./domain-status";

type WorkspaceContext = Awaited<ReturnType<typeof requireWorkspaceContext>>;

export const domainSelectColumns =
  "id, client_id, client_entity_id, domain, registrar, expires_on, auto_renew, cost, payment_responsibility, status, notes, clients(name), client_entities(display_name)";

export type DomainListFilters = {
  clientId: string | null;
  entityId: string | null;
  query: string;
  related: RelatedRecords;
  state: DomainState;
  today: string;
};

/**
 * Consulta da lista de domínios com os filtros da tela. A página e a exportação usam a mesma
 * função, então o arquivo baixado tem exatamente o que a lista mostra.
 */
export function domainListRequest(
  context: WorkspaceContext,
  filters: DomainListFilters,
  options: { count?: boolean } = {},
) {
  let request = context.supabase
    .from("domains")
    .select(domainSelectColumns, options.count ? { count: "exact" } : undefined)
    .eq("workspace_id", context.workspaceId)
    // Ativos antes dos cancelados ("active" < "cancelled"), cada grupo por expiração.
    .order("status")
    .order("expires_on");
  if (filters.clientId) request = request.eq("client_id", filters.clientId);
  if (filters.entityId) request = request.eq("client_entity_id", filters.entityId);
  if (filters.query) {
    const parts = textSearchParts(
      ["domain", "registrar", "payment_responsibility", "notes"],
      filters.query,
    );
    appendIdInFilter(parts, "client_id", filters.related.clientIds);
    appendIdInFilter(parts, "client_entity_id", filters.related.entityIds);
    request = request.or(parts.join(","));
  }
  if (filters.state === "active" || filters.state === "cancelled") {
    request = request.eq("status", filters.state);
  }
  if (filters.state === "overdue") {
    request = request.eq("status", "active").lt("expires_on", filters.today);
  }
  // "Vencendo" inclui os vencidos: é tudo o que pede renovação, o mesmo recorte do aviso no card
  // do cliente (`client_directory.expiring_domains`).
  if (filters.state === "expiring") {
    request = request.eq("status", "active").lte("expires_on", domainExpiringLimit(filters.today));
  }
  return request;
}
