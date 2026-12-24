import "server-only";

import type { NextRequest } from "next/server";

import { loadStatementEntries, readStatementParameters } from "@/features/statement/load-statement";
import { filterStatementEntries } from "@/features/statement/statement";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

/**
 * Lançamentos do extrato para exportar, com o período, o tipo e a busca da tela. A sessão e o
 * workspace vêm de `requireWorkspaceContext()`: ninguém lê outro workspace pela URL. Consulta
 * incompleta não vira arquivo, porque um extrato faltando linha parece um extrato certo.
 */
export async function loadStatementForExport(request: NextRequest) {
  const context = await requireWorkspaceContext();
  const { filter, query, range, today } = readStatementParameters(
    Object.fromEntries(request.nextUrl.searchParams),
    context.workspaceTimezone,
  );
  const { entries, error } = await loadStatementEntries(context, range);
  if (error) {
    return new Response("Não foi possível exportar o extrato agora. Tente de novo.", {
      status: 503,
    });
  }
  return { entries: filterStatementEntries(entries, filter, query), today };
}
