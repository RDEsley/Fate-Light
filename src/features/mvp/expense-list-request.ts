import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import type { ListPeriod } from "@/features/search/list-period";
import {
  appendIdInFilter,
  type FilterableRequest,
  textSearchParts,
} from "@/features/search/list-query";
import { expenseCategories, foldExpenseCategory } from "@/features/mvp/expense-categories";
import type { ExpenseScope } from "@/features/mvp/expense-scope";

type WorkspaceContext = Awaited<ReturnType<typeof requireWorkspaceContext>>;

export const expenseSelectColumns =
  "id, client_id, client_entity_id, billing_day, domain_id, domain_renewal_on, description, notes, category, amount, due_date, status, paid_at, payment_method, expense_type, expense_scope, reimbursed_by, paid_by_company, company_paid_amount, outside_source, outside_payer, auto_pay, recurrence_active, recurrence_frequency, recurrence_group_id, clients(name), client_entities(display_name), domains(domain, expires_on), own_products(name), fiscal_documents(id, kind, created_at, mime_type, size_bytes)";

export type ExpenseState = "all" | "paid" | "pending";
export type ExpenseDueWindow = "all" | "next7" | "overdue";

export function parseExpenseState(value: string | null | undefined): ExpenseState {
  return value === "pending" || value === "paid" ? value : "all";
}

// `due=next7` é o destino do card "Despesas nos próximos 7 dias" do dashboard: mesmo recorte que
// a RPC do painel conta, para o número e a lista nunca se contradizerem. `due=overdue` é o mesmo
// recorte de "Vencidas" em Cobranças: pendente com vencimento passado.
export function parseExpenseDueWindow(value: string | null | undefined): ExpenseDueWindow {
  return value === "next7" || value === "overdue" ? value : "all";
}

/** Filtros neutros, para buscar um registro específico independentemente do recorte da tela. */
export const unfiltered = {
  clientId: null,
  dueWindow: "all",
  entityId: null,
  instants: null,
  period: null,
  scope: "all",
  search: null,
} as const;

export type ExpenseListFilters = {
  clientId: string | null;
  dueWindow: ExpenseDueWindow;
  entityId: string | null;
  /** Instantes UTC do período, usados para as pagas (dia do pagamento no fuso do workspace). */
  instants: { gte: string | null; lt: string | null } | null;
  nextWeek: string;
  period: ListPeriod | null;
  /** Natureza do custo (ADR-0036); `all` mostra tudo. */
  scope: ExpenseScope | "all";
  /** Filtro `or` já montado da busca de texto, ou `null` sem busca. */
  search: string | null;
  today: string;
};

/** Busca de texto nas colunas da despesa e nos clientes e empresas com nome parecido. */
export function expenseSearchFilter(
  query: string,
  related: { clientIds: string[]; entityIds: string[] },
) {
  if (!query) return null;
  const parts = textSearchParts(["description", "category", "notes", "reimbursed_by"], query);
  // A categoria padrão é guardada como código ("hosting"); a busca é pelo nome que a tela mostra.
  const typed = foldExpenseCategory(query.trim());
  const codes = expenseCategories
    .filter(([, label]) => foldExpenseCategory(label).includes(typed))
    .map(([code]) => code);
  if (typed && codes.length) parts.push(`category.in.(${codes.join(",")})`);
  appendIdInFilter(parts, "client_id", related.clientIds);
  appendIdInFilter(parts, "client_entity_id", related.entityIds);
  return parts.join(",");
}

/**
 * Consulta das despesas com os recortes da tela. A lista paginada e a exportação partem daqui,
 * para o arquivo baixado ter exatamente o que a tela mostra. `status` nulo é "todas".
 *
 * Período: a pagar pelo vencimento, paga pelo dia do pagamento no fuso do workspace.
 */
export function expenseListRequest(
  context: Pick<WorkspaceContext, "supabase" | "workspaceId">,
  filters: ExpenseListFilters,
  status: "paid" | "pending" | null,
) {
  let request = context.supabase
    .from("expenses")
    .select(expenseSelectColumns, { count: "exact" })
    .eq("workspace_id", context.workspaceId)
    .order(status === "paid" ? "paid_at" : "due_date", {
      ascending: status !== "paid",
      nullsFirst: false,
    })
    // Desempate para a paginação não repetir nem pular despesas do mesmo dia.
    .order("id");
  if (status) request = request.eq("status", status);
  request = withExpenseFilters(request, filters, status);
  if (filters.dueWindow === "next7") {
    request = request.gte("due_date", filters.today).lte("due_date", filters.nextWeek);
  }
  if (filters.dueWindow === "overdue") {
    request = request.lt("due_date", filters.today);
    if (!status) request = request.eq("status", "pending");
  }
  return request;
}

/**
 * Totais do topo da lista: o mesmo período, cliente, empresa, natureza e busca, sem o corte da
 * página. Não seguem a situação porque a própria faixa separa vencidas, a vencer e pagas.
 */
export function expenseTotalsRequest(
  context: Pick<WorkspaceContext, "supabase" | "workspaceId">,
  filters: ExpenseListFilters,
  status: "paid" | "pending",
) {
  return withExpenseFilters(
    context.supabase
      .from("expenses")
      .select("id, amount, due_date")
      .eq("workspace_id", context.workspaceId)
      .eq("status", status)
      .order("id"),
    filters,
    status,
  );
}

function withExpenseFilters<Request extends FilterableRequest>(
  base: Request,
  filters: ExpenseListFilters,
  status: "paid" | "pending" | null,
) {
  let request = base;
  if (filters.scope !== "all") request = request.eq("expense_scope", filters.scope);
  if (filters.clientId) request = request.eq("client_id", filters.clientId);
  if (filters.entityId) request = request.eq("client_entity_id", filters.entityId);
  if (filters.search) request = request.or(filters.search);
  if (filters.period && status === "paid" && filters.instants) {
    if (filters.instants.gte) request = request.gte("paid_at", filters.instants.gte);
    if (filters.instants.lt) request = request.lt("paid_at", filters.instants.lt);
  } else if (filters.period) {
    // No mês atual, a conta atrasada de um mês anterior continua na lista.
    if (filters.period.start && !filters.period.month) {
      request = request.gte("due_date", filters.period.start);
    }
    if (filters.period.end) request = request.lte("due_date", filters.period.end);
  }
  return request;
}
