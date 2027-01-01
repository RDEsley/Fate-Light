import "server-only";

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
import { addDays, isoDateInTimeZone } from "@/features/mvp/format";
import { periodInstants, resolveListPeriod } from "@/features/search/list-period";
import { uuidParameter } from "@/features/search/list-query";
import { findRelatedRecords } from "@/features/search/related-records";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

/**
 * Cobranças para exportar, com os mesmos filtros da tela (situação, cliente, empresa, busca e
 * período), sem o corte de 50/100/200 da lista. A sessão e o workspace vêm de
 * `requireWorkspaceContext()`, então o visitante baixa os dados fictícios e ninguém lê outro
 * workspace pela URL.
 */
export async function loadChargesForExport(request: NextRequest) {
  const context = await requireWorkspaceContext();
  const parameters = request.nextUrl.searchParams;
  const query = parameters.get("q")?.trim().slice(0, 80) ?? "";
  const state = parseChargeState(parameters.get("state"));
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const clientId = uuidParameter(parameters.get("clientId"));
  const entityId = uuidParameter(parameters.get("entity"));
  const period = resolveListPeriod(
    {
      from: parameters.get("from") ?? undefined,
      period: parameters.get("period") ?? undefined,
      to: parameters.get("to") ?? undefined,
    },
    { narrowed: Boolean(query || state !== "all" || clientId || entityId), today },
  );
  const related = await findRelatedRecords(context.supabase, context.workspaceId, query);
  const filters: ChargeListFilters = {
    clientId,
    entityId,
    instants: period ? periodInstants(period, context.workspaceTimezone) : null,
    nextWeek: addDays(today, 7),
    period,
    search: chargeSearchFilter(query, related),
    today,
  };
  // `id` no fim da ordenação: as páginas de 1.000 não repetem nem pulam linhas.
  const load = (status: ChargeStatus, window: ChargeDueWindow | null = null) =>
    fetchAllRows((from, to) => chargeListRequest(context, filters, status, window).range(from, to));

  // "Todas" segue a ordem da tela: pendentes pelo vencimento, depois as resolvidas da mais
  // recente para a mais antiga.
  const results =
    state === "all"
      ? await Promise.all([
          load("pending"),
          load("pending", "courtesy"),
          load("paid"),
          load("cancelled"),
        ])
      : [
          await (state === "overdue" ||
          state === "next7" ||
          state === "undated" ||
          state === "courtesy"
            ? load("pending", state)
            : load(state)),
        ];
  if (results.some((result) => result.error)) {
    return new Response("Não foi possível exportar as cobranças agora. Tente de novo.", {
      status: 503,
    });
  }
  const [first, courtesies = [], ...resolved] = results.map((result) => result.data);
  const charges =
    state === "all" ? [...first, ...courtesies, ...newestResolvedFirst(resolved.flat())] : first;

  return { charges, context, today };
}
