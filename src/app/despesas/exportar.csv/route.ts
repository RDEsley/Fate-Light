import type { NextRequest } from "next/server";

import { csvDocument, csvResponse } from "@/features/export/csv";
import { expenseCsvHeaders, expenseCsvRow } from "@/features/export/finance-csv";
import {
  type ExpenseListFilters,
  expenseListRequest,
  expenseSearchFilter,
  parseExpenseDueWindow,
  parseExpenseState,
} from "@/features/mvp/expense-list-request";
import { parseExpenseScope } from "@/features/mvp/expense-scope";
import { addDays, isoDateInTimeZone } from "@/features/mvp/format";
import { parseListPeriod, periodInstants } from "@/features/search/list-period";
import { uuidParameter } from "@/features/search/list-query";
import { findRelatedRecords } from "@/features/search/related-records";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

/**
 * Exporta as despesas com os mesmos filtros da tela (situação, janela de vencimento, cliente,
 * empresa, busca e período), sem o corte da lista. A sessão e o workspace vêm de
 * `requireWorkspaceContext()`, então o visitante baixa os dados fictícios e ninguém lê outro
 * workspace pela URL.
 */
export async function GET(request: NextRequest) {
  const context = await requireWorkspaceContext();
  const parameters = request.nextUrl.searchParams;
  const query = parameters.get("q")?.trim().slice(0, 80) ?? "";
  const state = parseExpenseState(parameters.get("state"));
  const dueWindow = parseExpenseDueWindow(parameters.get("due"));
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const period = parseListPeriod(
    parameters.get("from") ?? undefined,
    parameters.get("to") ?? undefined,
  );
  const related = await findRelatedRecords(context.supabase, context.workspaceId, query);
  const filters: ExpenseListFilters = {
    clientId: uuidParameter(parameters.get("clientId")),
    dueWindow,
    entityId: uuidParameter(parameters.get("entity")),
    instants: period ? periodInstants(period, context.workspaceTimezone) : null,
    nextWeek: addDays(today, 7),
    period,
    scope: parseExpenseScope(parameters.get("scope")),
    search: expenseSearchFilter(query, related),
    today,
  };
  // `id` no fim da ordenação: as páginas de 1.000 não repetem nem pulam linhas.
  const load = (status: "paid" | "pending" | null) =>
    fetchAllRows((from, to) =>
      expenseListRequest(context, filters, status).order("id").range(from, to),
    );

  // "Todas" sem janela segue a ordem da tela: a pagar pelo vencimento, depois as pagas da mais
  // recente para a mais antiga.
  const results =
    state === "all" && dueWindow === "all"
      ? await Promise.all([load("pending"), load("paid")])
      : [await load(state === "all" ? null : state)];
  if (results.some((result) => result.error)) {
    return new Response("Não foi possível exportar as despesas agora. Tente de novo.", {
      status: 503,
    });
  }
  const expenses = results.flatMap((result) => result.data);

  return csvResponse(
    csvDocument(
      expenseCsvHeaders,
      expenses.map((expense) => expenseCsvRow(expense, context.workspaceTimezone, today)),
    ),
    `despesas-${today}.csv`,
  );
}
