import type { NextRequest } from "next/server";

import { csvDocument, csvResponse } from "@/features/export/csv";
import { chargeCsvHeaders, chargeCsvRow } from "@/features/export/finance-csv";

import { loadChargesForExport } from "../export-data";

/** CSV das cobranças com os filtros da tela, para importar em outro sistema. */
export async function GET(request: NextRequest) {
  const loaded = await loadChargesForExport(request);
  if (loaded instanceof Response) return loaded;
  const { charges, context, today } = loaded;

  return csvResponse(
    csvDocument(
      chargeCsvHeaders,
      charges.map((charge) => chargeCsvRow(charge, context.workspaceTimezone, today)),
    ),
    `cobrancas-${today}.csv`,
  );
}
