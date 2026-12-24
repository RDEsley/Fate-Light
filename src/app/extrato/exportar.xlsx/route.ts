import type { NextRequest } from "next/server";

import { statementExportColumns, statementExportRow } from "@/features/export/statement-export";
import { xlsxResponse, xlsxWorkbook } from "@/features/export/xlsx";

import { loadStatementForExport } from "../export-data";

/** Planilha do extrato com o recorte da tela: entradas e saídas somam em colunas próprias. */
export async function GET(request: NextRequest) {
  const loaded = await loadStatementForExport(request);
  if (loaded instanceof Response) return loaded;

  return xlsxResponse(
    xlsxWorkbook({
      columns: statementExportColumns,
      name: "Extrato",
      rows: loaded.entries.map(statementExportRow),
    }),
    `extrato-${loaded.today}.xlsx`,
  );
}
