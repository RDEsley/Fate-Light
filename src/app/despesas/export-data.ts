import "server-only";

import type { NextRequest } from "next/server";

import {
  type ExpenseListFilters,
  expenseListRequest,
  expenseSearchFilter,
  parseExpenseDueWindow,
  parseExpenseState,
} from "@/features/mvp/expense-list-request";
import { parseExpenseScope } from "@/features/mvp/expense-scope";
import { addDays, isoDateInTimeZone } from "@/features/mvp/format";
import { periodInstants, resolveListPeriod } from "@/features/search/list-period";
import { uuidParameter } from "@/features/search/list-query";
import { findRelatedRecords } from "@/features/search/related-records";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

/**
 * Despesas para exportar, com os mesmos filtros da tela (situação, janela de vencimento, cliente,
 * empresa, busca e período), sem o corte da lista. A sessão e o workspace vêm de
 * `requireWorkspaceContext()`, então o visitante baixa os dados fictícios e ninguém lê outro
 * workspace pela URL.
 */
export async function loadExpensesForExport(request: NextRequest) {
  const context = await requireWorkspaceContext();
  const parameters = request.nextUrl.searchParams;
  const query = parameters.get("q")?.trim().slice(0, 80) ?? "";
  const state = parseExpenseState(parameters.get("state"));
  const dueWindow = parseExpenseDueWindow(parameters.get("due"));
  const scope = parseExpenseScope(parameters.get("scope"));
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const clientId = uuidParameter(parameters.get("clientId"));
  const entityId = uuidParameter(parameters.get("entity"));
  const period = resolveListPeriod(
    {
      from: parameters.get("from") ?? undefined,
      period: parameters.get("period") ?? undefined,
      to: parameters.get("to") ?? undefined,
    },
    {
      narrowed: Boolean(
        query || state !== "all" || dueWindow !== "all" || scope !== "all" || clientId || entityId,
      ),
      today,
    },
  );
  const related = await findRelatedRecords(context.supabase, context.workspaceId, query);
  const filters: ExpenseListFilters = {
    clientId,
    dueWindow,
    entityId,
    instants: period ? periodInstants(period, context.workspaceTimezone) : null,
    nextWeek: addDays(today, 7),
    period,
    scope,
    search: expenseSearchFilter(query, related),
    today,
  };
  // `id` no fim da ordenação: as páginas de 1.000 não repetem nem pulam linhas.
  const load = (status: "paid" | "pending" | null) =>
    fetchAllRows((from, to) => expenseListRequest(context, filters, status).range(from, to));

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

  return { expenses, context, today };
}
