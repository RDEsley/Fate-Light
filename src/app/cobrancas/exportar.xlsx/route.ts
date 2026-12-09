import type { NextRequest } from "next/server";

import { chargeExportColumns, chargeExportRow } from "@/features/export/finance-csv";
import { xlsxResponse, xlsxWorkbook } from "@/features/export/xlsx";

import { loadChargesForExport } from "../export-data";

/** Planilha das cobranças com os filtros da tela: valores e datas de verdade e total no fim. */
export async function GET(request: NextRequest) {
  const loaded = await loadChargesForExport(request);
  if (loaded instanceof Response) return loaded;
  const { charges, context, today } = loaded;

  return xlsxResponse(
    xlsxWorkbook({
      columns: chargeExportColumns,
      name: "Cobranças",
      rows: charges.map((charge) => chargeExportRow(charge, context.workspaceTimezone, today)),
    }),
    `cobrancas-${today}.xlsx`,
  );
}
