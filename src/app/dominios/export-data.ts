import "server-only";

import type { NextRequest } from "next/server";

import { domainListRequest } from "@/features/domains/domain-list-request";
import { parseDomainState } from "@/features/domains/domain-status";
import { isoDateInTimeZone } from "@/features/mvp/format";
import { uuidParameter } from "@/features/search/list-query";
import { findRelatedRecords } from "@/features/search/related-records";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

/**
 * Domínios para exportar, com os filtros da tela e sem o corte da paginação. A sessão e o
 * workspace vêm de `requireWorkspaceContext()`: o visitante baixa os dados fictícios e ninguém
 * lê outro workspace pela URL.
 */
export async function loadDomainsForExport(request: NextRequest) {
  const context = await requireWorkspaceContext();
  const parameters = request.nextUrl.searchParams;
  const query = parameters.get("q")?.trim().slice(0, 80) ?? "";
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const related = await findRelatedRecords(context.supabase, context.workspaceId, query);
  const { data, error } = await fetchAllRows((from, to) =>
    domainListRequest(context, {
      clientId: uuidParameter(parameters.get("clientId")),
      entityId: uuidParameter(parameters.get("entity")),
      query,
      related,
      state: parseDomainState(parameters.get("state")),
      today,
    })
      .order("id")
      .range(from, to),
  );
  if (error) {
    return new Response("Não foi possível exportar os domínios agora. Tente de novo.", {
      status: 503,
    });
  }
  return { domains: data, today };
}
