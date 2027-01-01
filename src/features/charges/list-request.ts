import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import type { ListPeriod } from "@/features/search/list-period";
import {
  appendIdInFilter,
  type FilterableRequest,
  textSearchParts,
} from "@/features/search/list-query";

type WorkspaceContext = Awaited<ReturnType<typeof requireWorkspaceContext>>;

export const chargeSelectColumns =
  "id, client_id, product_id, client_entity_id, client_service_id, description, notes, due_date, created_at, company_revenue, media_budget, additional_fee, additional_fee_is_revenue, gross_total, status, paid_at, cancelled_at, payment_method, delay_reason, delay_reason_code, delay_recorded_at, cancel_reason, cancel_reason_code, clients(name), own_products(name), client_entities(display_name), client_services(billing_type, installment_count), fiscal_documents(id, kind, created_at, mime_type, size_bytes)";

// Vencidas e próximos 7 dias são recortes das pendentes, com os mesmos nomes de Despesas.
export const chargeStateFilters = [
  ["all", "Todas"],
  ["pending", "Pendentes"],
  ["overdue", "Vencidas"],
  ["next7", "Próximos 7 dias"],
  ["undated", "Sem data"],
  ["courtesy", "Cortesias a confirmar"],
  ["paid", "Pagas"],
  ["cancelled", "Canceladas"],
] as const;
export type ChargeStateFilter = (typeof chargeStateFilters)[number][0];

export function parseChargeState(value: string | null | undefined): ChargeStateFilter {
  return chargeStateFilters.find(([state]) => state === value)?.[0] ?? "all";
}

/** Busca de texto nas colunas da cobrança e nos clientes e empresas com nome parecido. */
export function chargeSearchFilter(
  query: string,
  related: { clientIds: string[]; entityIds: string[]; productIds: string[] },
) {
  if (!query) return null;
  const parts = textSearchParts(
    ["description", "payment_method", "notes", "delay_reason", "cancel_reason"],
    query,
  );
  appendIdInFilter(parts, "client_id", related.clientIds);
  appendIdInFilter(parts, "client_entity_id", related.entityIds);
  appendIdInFilter(parts, "product_id", related.productIds);
  return parts.join(",");
}

export type ChargeStatus = "cancelled" | "paid" | "pending";
export type ChargeDueWindow = "courtesy" | "next7" | "overdue" | "undated";

export type ChargeListFilters = {
  clientId: string | null;
  entityId: string | null;
  /** Instantes UTC do período, usados para pagas e canceladas (o dia no fuso do workspace). */
  instants: { gte: string | null; lt: string | null } | null;
  nextWeek: string;
  period: ListPeriod | null;
  /** Filtro `or` já montado da busca de texto, ou `null` sem busca. */
  search: string | null;
  today: string;
};

/**
 * Consulta de uma situação de cobrança com os recortes da tela: cliente, empresa, janela de
 * vencimento, período e busca. A lista paginada e a exportação partem daqui, para o arquivo
 * baixado ter exatamente o que a tela mostra.
 *
 * Período: pendente pelo vencimento, paga pelo dia do pagamento e cancelada pelo dia do
 * cancelamento, no fuso do workspace.
 */
/** Uma cobrança específica do workspace, fora do recorte da tela (o alvo de um alerta). */
export function chargeByIdRequest(
  context: Pick<WorkspaceContext, "supabase" | "workspaceId">,
  id: string,
) {
  return context.supabase
    .from("charges")
    .select(chargeSelectColumns)
    .eq("workspace_id", context.workspaceId)
    .eq("id", id);
}

export function chargeListRequest(
  context: Pick<WorkspaceContext, "supabase" | "workspaceId">,
  filters: ChargeListFilters,
  status: ChargeStatus,
  window: ChargeDueWindow | null = null,
) {
  let request = context.supabase
    .from("charges")
    .select(chargeSelectColumns, { count: "exact" })
    .eq("workspace_id", context.workspaceId)
    .eq("status", status)
    .order(status === "pending" ? "due_date" : status === "paid" ? "paid_at" : "cancelled_at", {
      ascending: status === "pending",
      nullsFirst: false,
    })
    // Muitas cobranças vencem no mesmo dia: sem desempate, uma podia repetir numa página e
    // outra não aparecer em nenhuma.
    .order("id");
  request = withChargeFilters(request, filters, status, window === "courtesy");
  if (window === "overdue") request = request.lt("due_date", filters.today);
  if (window === "next7") {
    request = request.gte("due_date", filters.today).lte("due_date", filters.nextWeek);
  }
  if (window === "undated") request = request.is("due_date", null);
  return request;
}

/**
 * Totais do topo da lista: o mesmo período, cliente, empresa e busca, sem o corte da página. Não
 * seguem a situação porque a própria faixa separa vencidas, a vencer e recebidas.
 */
export function chargeTotalsRequest(
  context: Pick<WorkspaceContext, "supabase" | "workspaceId">,
  filters: ChargeListFilters,
  status: "paid" | "pending",
) {
  return withChargeFilters(
    context.supabase
      .from("charges")
      .select(
        "id, gross_total, company_revenue, additional_fee, additional_fee_is_revenue, due_date",
      )
      .eq("workspace_id", context.workspaceId)
      .eq("status", status)
      .order("id"),
    filters,
    status,
    false,
  );
}

function withChargeFilters<Request extends FilterableRequest>(
  base: Request,
  filters: ChargeListFilters,
  status: ChargeStatus,
  courtesy: boolean,
) {
  let request = base;
  // Ciclo de R$ 0 não é dívida: só espera confirmação, então tem recorte próprio e fica fora das
  // pendentes e vencidas.
  if (status === "pending") {
    request = courtesy ? request.eq("gross_total", 0) : request.neq("gross_total", 0);
  }
  if (filters.clientId) request = request.eq("client_id", filters.clientId);
  if (filters.entityId) request = request.eq("client_entity_id", filters.entityId);
  if (filters.period && status === "pending") {
    if (filters.period.month) {
      request = request.or(`due_date.lte.${filters.period.end},due_date.is.null`);
    } else {
      if (filters.period.start) request = request.gte("due_date", filters.period.start);
      if (filters.period.end) request = request.lte("due_date", filters.period.end);
    }
  }
  if (filters.instants && status !== "pending") {
    const column = status === "paid" ? "paid_at" : "cancelled_at";
    if (filters.instants.gte) request = request.gte(column, filters.instants.gte);
    if (filters.instants.lt) request = request.lt(column, filters.instants.lt);
  }
  if (filters.search) request = request.or(filters.search);
  return request;
}
