import type { NextRequest } from "next/server";

import { csvDocument, csvResponse } from "@/features/export/csv";
import { csvValue } from "@/features/export/finance-csv";
import { statementExportColumns, statementExportRow } from "@/features/export/statement-export";

import { loadStatementForExport } from "../export-data";

/** CSV do extrato com o recorte da tela, para importar em outro sistema. */
export async function GET(request: NextRequest) {
  const loaded = await loadStatementForExport(request);
  if (loaded instanceof Response) return loaded;

  return csvResponse(
    csvDocument(
      statementExportColumns.map((column) => column.header),
      loaded.entries.map((entry) => statementExportRow(entry).map(csvValue)),
    ),
    `extrato-${loaded.today}.csv`,
  );
}
