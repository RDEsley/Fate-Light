import type { StatementEntry, StatementKind } from "@/features/statement/statement";

import type { SheetCell, SheetColumn } from "./xlsx";

/**
 * Entradas e saídas em colunas separadas: cada uma soma sozinha, e o que não mexe no saldo
 * (repasse e pago por fora) fica em coluna própria para não entrar no resultado por engano.
 */
export const statementExportColumns = [
  { header: "Data", width: 12 },
  { header: "Tipo", width: 18 },
  { header: "Lançamento", width: 34 },
  { header: "Detalhe", width: 44 },
  { header: "Entrada", width: 15 },
  { header: "Saída", width: 15 },
  { header: "Fora do caixa", width: 15 },
  { header: "Observação", width: 44 },
] as const satisfies readonly SheetColumn[];

export const statementKindLabels: Record<StatementKind, string> = {
  expense: "Saída",
  income: "Entrada",
  outside: "Pago por fora",
  passthrough: "Passou pela conta",
};

export function statementExportRow(entry: StatementEntry) {
  const money = (matches: boolean): SheetCell => ({
    cents: matches ? entry.cents : null,
    kind: "money",
  });
  return [
    { iso: entry.date, kind: "date" },
    { kind: "text", value: statementKindLabels[entry.kind] },
    { kind: "text", value: entry.title },
    { kind: "text", value: entry.subtitle },
    money(entry.kind === "income"),
    money(entry.kind === "expense"),
    money(entry.kind === "outside" || entry.kind === "passthrough"),
    { kind: "text", value: entry.note ?? "" },
  ] satisfies SheetCell[];
}
