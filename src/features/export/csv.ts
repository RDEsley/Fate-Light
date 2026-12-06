import { formatDatePtBr, isoDateOfInstant } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";

/**
 * Planilhas tratam como fórmula a célula que começa por um destes caracteres. Uma descrição
 * "=HIPERLINK(...)" cadastrada no sistema viraria fórmula ao abrir o arquivo; o apóstrofo na
 * frente faz o Excel e o LibreOffice mostrarem o texto como veio.
 */
const formulaStart = /^[=+\-@\t\r]/;
const plainNumber = /^-?\d+(?:,\d+)?$/;

export function csvCell(value: string) {
  const safe = formulaStart.test(value) && !plainNumber.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/**
 * BOM, ponto e vírgula e CRLF: é o formato que o Excel em português abre direto, com acentos e
 * uma coluna por campo. Com vírgula, ele junta tudo numa coluna só.
 */
export function csvDocument(headers: readonly string[], rows: readonly (readonly string[])[]) {
  const lines = [headers, ...rows.map((row) => headers.map((_, index) => row[index] ?? ""))];
  return `\uFEFF${lines.map((row) => row.map(csvCell).join(";")).join("\r\n")}`;
}

/** Valor do banco em "1234,50": sem separador de milhar, para a planilha somar a coluna. */
export function csvMoney(value: number | string | null | undefined) {
  const cents = persistedToCents(value);
  if (cents === null) return "";
  return csvCents(cents);
}

export function csvCents(cents: number) {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  return `${sign}${Math.trunc(absolute / 100)},${String(absolute % 100).padStart(2, "0")}`;
}

/** Data `YYYY-MM-DD` em DD/MM/AAAA; vazio quando não há data. */
export function csvDate(value: string | null | undefined) {
  return value ? formatDatePtBr(value) : "";
}

/** Instante (pagamento, cancelamento) como o dia em que aconteceu no fuso do workspace. */
export function csvInstantDate(value: string | null | undefined, timeZone: string) {
  return value ? formatDatePtBr(isoDateOfInstant(value, timeZone)) : "";
}

export function csvResponse(content: string, filename: string) {
  return new Response(content, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Type": "text/csv; charset=utf-8",
    },
  });
}
