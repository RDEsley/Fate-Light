import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import type { RelatedRecords } from "@/features/search/related-records";
import { appendIdInFilter, textSearchParts } from "@/features/search/list-query";

import { domainExpiringLimit, type DomainState } from "./domain-status";

type WorkspaceContext = Awaited<ReturnType<typeof requireWorkspaceContext>>;

export const domainSelectColumns =
  "id, client_id, client_entity_id, domain, registrar, expires_on, auto_renew, cost, payment_responsibility, status, notes, clients(name), client_entities(display_name)";

/** Domínio que pede renovação nos próximos 30 dias e ainda não tem despesa para isso. */
export type DomainRenewalExpense = { id: string; status: string };

/**
 * Despesas de renovação do vencimento atual de cada domínio. A despesa de um vencimento que já
 * passou pela renovação não conta: o domínio renovado volta a aceitar uma nova.
 */
export async function loadRenewalExpenses(
  context: Pick<WorkspaceContext, "supabase" | "workspaceId">,
  domains: { expires_on: string; id: string }[],
) {
  const found = new Map<string, DomainRenewalExpense>();
  if (!domains.length) return found;
  const { data } = await context.supabase
    .from("expenses")
    .select("id, status, domain_id, domain_renewal_on")
    .eq("workspace_id", context.workspaceId)
    .in(
      "domain_id",
      domains.map((domain) => domain.id),
    );
  const expiries = new Map(domains.map((domain) => [domain.id, domain.expires_on]));
  for (const row of data ?? []) {
    if (row.domain_id && expiries.get(row.domain_id) === row.domain_renewal_on) {
      found.set(row.domain_id, { id: row.id, status: row.status });
    }
  }
  return found;
}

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
  context: Pick<WorkspaceContext, "supabase" | "workspaceId">,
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
