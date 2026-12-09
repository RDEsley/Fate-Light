import type { NextRequest } from "next/server";

import { csvDocument, csvResponse } from "@/features/export/csv";
import { domainCsvHeaders, domainCsvRow } from "@/features/export/domain-export";

import { loadDomainsForExport } from "../export-data";

/** CSV dos domínios com os filtros da tela, para importar em outro sistema. */
export async function GET(request: NextRequest) {
  const loaded = await loadDomainsForExport(request);
  if (loaded instanceof Response) return loaded;
  const { domains, today } = loaded;

  return csvResponse(
    csvDocument(
      domainCsvHeaders,
      domains.map((domain) => domainCsvRow(domain, today)),
    ),
    `dominios-${today}.csv`,
  );
}
