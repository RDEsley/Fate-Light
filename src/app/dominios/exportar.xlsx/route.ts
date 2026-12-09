import type { NextRequest } from "next/server";

import { domainExportColumns, domainExportRow } from "@/features/export/domain-export";
import { xlsxResponse, xlsxWorkbook } from "@/features/export/xlsx";

import { loadDomainsForExport } from "../export-data";

/** Planilha dos domínios com os filtros da tela: datas e custos de verdade e total no fim. */
export async function GET(request: NextRequest) {
  const loaded = await loadDomainsForExport(request);
  if (loaded instanceof Response) return loaded;
  const { domains, today } = loaded;

  return xlsxResponse(
    xlsxWorkbook({
      columns: domainExportColumns,
      name: "Domínios",
      rows: domains.map((domain) => domainExportRow(domain, today)),
    }),
    `dominios-${today}.xlsx`,
  );
}
