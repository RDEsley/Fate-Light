import type { NextRequest } from "next/server";

import {
  type ChargeDueWindow,
  type ChargeListFilters,
  type ChargeStatus,
  chargeListRequest,
  chargeSearchFilter,
  parseChargeState,
} from "@/features/charges/list-request";
import { newestResolvedFirst } from "@/features/charges/resolution-order";
import { csvDocument, csvResponse } from "@/features/export/csv";
import { chargeCsvHeaders, chargeCsvRow } from "@/features/export/finance-csv";
import { addDays, isoDateInTimeZone } from "@/features/mvp/format";
import { parseListPeriod, periodInstants } from "@/features/search/list-period";
import { uuidParameter } from "@/features/search/list-query";
import { findRelatedRecords } from "@/features/search/related-records";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

/**
 * Exporta as cobranças com os mesmos filtros da tela (situação, cliente, empresa, busca e
 * período), sem o corte de 50/100/200 da lista. A sessão e o workspace vêm de
 * `requireWorkspaceContext()`, então o visitante baixa os dados fictícios e ninguém lê outro
 * workspace pela URL.
 */
export async function GET(request: NextRequest) {
  const context = await requireWorkspaceContext();
  const parameters = request.nextUrl.searchParams;
  const query = parameters.get("q")?.trim().slice(0, 80) ?? "";
  const state = parseChargeState(parameters.get("state"));
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const period = parseListPeriod(
    parameters.get("from") ?? undefined,
    parameters.get("to") ?? undefined,
  );
  const related = await findRelatedRecords(context.supabase, context.workspaceId, query);
  const filters: ChargeListFilters = {
    clientId: uuidParameter(parameters.get("clientId")),
    entityId: uuidParameter(parameters.get("entity")),
    instants: period ? periodInstants(period, context.workspaceTimezone) : null,
    nextWeek: addDays(today, 7),
    period,
    search: chargeSearchFilter(query, related),
    today,
  };
  // `id` no fim da ordenação: as páginas de 1.000 não repetem nem pulam linhas.
  const load = (status: ChargeStatus, window: ChargeDueWindow | null = null) =>
    fetchAllRows((from, to) =>
      chargeListRequest(context, filters, status, window).order("id").range(from, to),
    );

  // "Todas" segue a ordem da tela: pendentes pelo vencimento, depois as resolvidas da mais
  // recente para a mais antiga.
  const results =
    state === "all"
      ? await Promise.all([load("pending"), load("paid"), load("cancelled")])
      : [
          await (state === "overdue" || state === "next7" || state === "undated"
            ? load("pending", state)
            : load(state)),
        ];
  if (results.some((result) => result.error)) {
    return new Response("Não foi possível exportar as cobranças agora. Tente de novo.", {
      status: 503,
    });
  }
  const [first, ...resolved] = results.map((result) => result.data);
  const charges = state === "all" ? [...first, ...newestResolvedFirst(resolved.flat())] : first;

  return csvResponse(
    csvDocument(
      chargeCsvHeaders,
      charges.map((charge) => chargeCsvRow(charge, context.workspaceTimezone, today)),
    ),
    `cobrancas-${today}.csv`,
  );
}
