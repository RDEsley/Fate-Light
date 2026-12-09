import type { NextRequest } from "next/server";

import { csvDocument, csvResponse } from "@/features/export/csv";
import { expenseCsvHeaders, expenseCsvRow } from "@/features/export/finance-csv";

import { loadExpensesForExport } from "../export-data";

/** CSV das despesas com os filtros da tela, para importar em outro sistema. */
export async function GET(request: NextRequest) {
  const loaded = await loadExpensesForExport(request);
  if (loaded instanceof Response) return loaded;
  const { context, expenses, today } = loaded;

  return csvResponse(
    csvDocument(
      expenseCsvHeaders,
      expenses.map((expense) => expenseCsvRow(expense, context.workspaceTimezone, today)),
    ),
    `despesas-${today}.csv`,
  );
}
