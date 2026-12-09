import { crc32 as nodeCrc32 } from "node:zlib";

import readWorkbook from "read-excel-file/node";
import { describe, expect, it } from "vitest";

import { chargeExportColumns, chargeExportRow } from "@/features/export/finance-csv";
import { columnName, crc32, excelDateSerial, xlsxWorkbook } from "@/features/export/xlsx";
import { isSafeXlsxArchive } from "@/features/import/xlsx-guard";

const charge = {
  additional_fee: "0.00",
  additional_fee_is_revenue: true,
  cancel_reason: null,
  cancelled_at: null,
  client_entities: null,
  clients: { name: "Cliente <Exemplo> & Cia" },
  company_revenue: "1350.00",
  delay_reason: null,
  description: '=HIPERLINK("x")',
  due_date: "2026-12-10",
  fiscal_documents: [],
  gross_total: "1350.00",
  media_budget: "0.00",
  notes: null,
  paid_at: null,
  payment_method: null,
  status: "pending",
};

function sheetXml(bytes: Uint8Array) {
  // O ZIP é sem compressão: o XML da aba aparece como texto no arquivo.
  const text = new TextDecoder().decode(bytes);
  const start = text.indexOf("<worksheet");
  return text.slice(start, text.indexOf("</worksheet>", start));
}

describe("exportação em planilha .xlsx", () => {
  it("calcula o CRC do ZIP igual ao Node", () => {
    const data = new TextEncoder().encode("Fate Light, cobranças e despesas");
    expect(crc32(data)).toBe(nodeCrc32(data));
  });

  it("nomeia colunas e converte datas sem passar pelo fuso", () => {
    expect([columnName(0), columnName(25), columnName(26), columnName(27)]).toEqual([
      "A",
      "Z",
      "AA",
      "AB",
    ]);
    expect(excelDateSerial("1900-03-01")).toBe(61);
    expect(excelDateSerial("2026-12-10")).toBe(46366);
  });

  it("gera um arquivo que a importação aceita e lê de volta com tipos de verdade", async () => {
    const bytes = xlsxWorkbook({
      columns: chargeExportColumns,
      name: "Cobranças",
      rows: [chargeExportRow(charge, "America/Sao_Paulo", "2026-12-01")],
    });

    expect(isSafeXlsxArchive(Buffer.from(bytes))).toBe(true);
    const [sheet] = await readWorkbook(Buffer.from(bytes));
    const [header, row] = sheet!.data;
    expect(header?.slice(0, 6)).toEqual([
      "Vencimento",
      "Situação",
      "Cliente",
      "Empresa",
      "Descrição",
      "Total bruto",
    ]);
    expect(row?.[0]).toBeInstanceOf(Date);
    expect(row?.[2]).toBe("Cliente <Exemplo> & Cia");
    // Texto que parece fórmula entra como texto: na planilha ele não é executado.
    expect(row?.[4]).toBe('=HIPERLINK("x")');
    expect(row?.[5]).toBe(1350);
  });

  it("congela o cabeçalho, liga o filtro e soma as colunas de valor no fim", () => {
    const rows = [chargeExportRow(charge, "America/Sao_Paulo", "2026-12-01")];
    const xml = sheetXml(xlsxWorkbook({ columns: chargeExportColumns, name: "Cobranças", rows }));

    expect(xml).toContain('state="frozen"');
    expect(xml).toContain('<autoFilter ref="A1:R2"/>');
    expect(xml).toContain("<f>SUBTOTAL(109,F2:F2)</f>");
    expect(xml).not.toContain("<f>SUBTOTAL(109,A2");
  });
});
