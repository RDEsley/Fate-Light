import type { NextRequest } from "next/server";

import { expenseExportColumns, expenseExportRow } from "@/features/export/finance-csv";
import { xlsxResponse, xlsxWorkbook } from "@/features/export/xlsx";

import { loadExpensesForExport } from "../export-data";

/** Planilha das despesas com os filtros da tela: valores e datas de verdade e total no fim. */
export async function GET(request: NextRequest) {
  const loaded = await loadExpensesForExport(request);
  if (loaded instanceof Response) return loaded;
  const { context, expenses, today } = loaded;

  return xlsxResponse(
    xlsxWorkbook({
      columns: expenseExportColumns,
      name: "Despesas",
      rows: expenses.map((expense) => expenseExportRow(expense, context.workspaceTimezone, today)),
    }),
    `despesas-${today}.xlsx`,
  );
}
