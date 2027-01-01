import "server-only";

import {
  dashboardPeriodBounds,
  isoDateInTimeZone,
  parseCustomRange,
  type DashboardPeriod,
} from "@/features/mvp/format";
import { periodInstants } from "@/features/search/list-period";
import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { buildStatementEntries, parseStatementFilter } from "./statement";

type Context = Awaited<ReturnType<typeof requireWorkspaceContext>>;

export const statementPeriods = [
  { label: "Todo o período", value: "all" },
  { label: "7 dias", value: "7d" },
  { label: "30 dias", value: "30d" },
  { label: "90 dias", value: "90d" },
  { label: "Este mês", value: "month" },
] as const;

const chargeColumns =
  "id, client_id, description, company_revenue, additional_fee, additional_fee_is_revenue, media_budget, paid_at, payment_method, clients(name), own_products(name)";
const expenseColumns =
  "id, description, category, amount, paid_at, payment_method, expense_scope, paid_by_company, company_paid_amount, outside_source, outside_payer, clients(name)";

export type StatementParameters = {
  busca?: string;
  from?: string;
  period?: string;
  to?: string;
  type?: string;
};

/** Lê período, tipo e busca da URL; a tela e a exportação partem do mesmo recorte. */
export function readStatementParameters(parameters: StatementParameters, timeZone: string) {
  const customRange =
    parameters.period === "custom" ? parseCustomRange(parameters.from, parameters.to) : null;
  const period: DashboardPeriod = customRange
    ? "custom"
    : (statementPeriods.find(({ value }) => value === parameters.period)?.value ?? "month");
  const today = isoDateInTimeZone(timeZone);
  const { end, start } = dashboardPeriodBounds(period, today, customRange);
  return {
    end,
    filter: parseStatementFilter(parameters.type),
    period,
    query: (parameters.busca ?? "").slice(0, 80),
    range: { end, start: period === "all" ? null : start },
    start,
    today,
  };
}

/** Lançamentos pagos no intervalo; `error` indica que alguma das duas consultas falhou. */
export async function loadStatementEntries(
  context: Pick<Context, "supabase" | "workspaceId" | "workspaceTimezone">,
  range: { end: string; start: string | null },
) {
  const instants = periodInstants(range, context.workspaceTimezone);
  const [charges, expenses] = await Promise.all([
    fetchAllRows((from, to) => {
      let request = context.supabase
        .from("charges")
        .select(chargeColumns)
        .eq("workspace_id", context.workspaceId)
        .eq("status", "paid");
      if (instants.gte) request = request.gte("paid_at", instants.gte);
      if (instants.lt) request = request.lt("paid_at", instants.lt);
      return request.order("id").range(from, to);
    }),
    fetchAllRows((from, to) => {
      let request = context.supabase
        .from("expenses")
        .select(expenseColumns)
        .eq("workspace_id", context.workspaceId)
        .eq("status", "paid");
      if (instants.gte) request = request.gte("paid_at", instants.gte);
      if (instants.lt) request = request.lt("paid_at", instants.lt);
      return request.order("id").range(from, to);
    }),
  ]);
  return {
    entries: buildStatementEntries(charges.data, expenses.data, context.workspaceTimezone),
    error: Boolean(charges.error || expenses.error),
  };
}
