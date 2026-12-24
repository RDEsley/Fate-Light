import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const session = vi.hoisted(() => ({ context: null as unknown }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: async () => session.context,
}));

import { GET as exportCsv } from "@/app/extrato/exportar.csv/route";
import { GET as exportXlsx } from "@/app/extrato/exportar.xlsx/route";
import { statementExportColumns, statementExportRow } from "@/features/export/statement-export";
import { loadStatementEntries, readStatementParameters } from "@/features/statement/load-statement";
import { statementTotals, type StatementEntry } from "@/features/statement/statement";
import { createDemoClient } from "@/lib/demo/client";
import { buildDemoDataset, demoWorkspaceId } from "@/lib/demo/dataset";

const today = "2026-10-08";
const timeZone = "America/Sao_Paulo";

function context() {
  return {
    supabase: createDemoClient(buildDemoDataset(today)),
    workspaceId: demoWorkspaceId,
    workspaceTimezone: timeZone,
  };
}

const entry: StatementEntry = {
  cents: 15000,
  date: today,
  group: "Cliente",
  href: "/cobrancas",
  id: "charge-1",
  kind: "income",
  note: null,
  subtitle: "Mensalidade",
  title: "Cliente",
};

async function csvLines(search: string) {
  const response = await exportCsv(
    new NextRequest(`https://app.example/extrato/exportar.csv${search}`),
  );
  return { lines: (await response.text()).split("\r\n"), response };
}

describe("exportação do extrato", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(`${today}T15:00:00.000Z`), toFake: ["Date"] });
    session.context = context();
    return () => vi.useRealTimers();
  });

  it("separa entrada, saída e o que não mexe no saldo", () => {
    const column = (header: string) =>
      statementExportColumns.findIndex((item) => item.header === header);
    const cents = (kind: StatementEntry["kind"], header: string) =>
      statementExportRow({ ...entry, kind })[column(header)];
    expect(cents("income", "Entrada")).toEqual({ cents: 15000, kind: "money" });
    expect(cents("income", "Saída")).toEqual({ cents: null, kind: "money" });
    expect(cents("expense", "Saída")).toEqual({ cents: 15000, kind: "money" });
    expect(cents("passthrough", "Fora do caixa")).toEqual({ cents: 15000, kind: "money" });
    expect(cents("outside", "Fora do caixa")).toEqual({ cents: 15000, kind: "money" });
  });

  it("período inválido na URL cai no mês atual", () => {
    expect(readStatementParameters({ from: "2026-13-01", period: "custom" }, timeZone).period).toBe(
      "month",
    );
    expect(readStatementParameters({ period: "all" }, timeZone).range.start).toBeNull();
  });

  it("o CSV soma o mesmo que a tela e respeita o filtro de tipo", async () => {
    const { range } = readStatementParameters({ period: "90d" }, timeZone);
    const { entries, error } = await loadStatementEntries(context() as never, range);
    expect(error).toBe(false);
    expect(entries.length).toBeGreaterThan(0);

    const all = await csvLines("?period=90d");
    expect(all.response.headers.get("content-disposition")).toContain(`extrato-${today}.csv`);
    expect(all.lines).toHaveLength(entries.length + 1);

    const income = await csvLines("?period=90d&type=in");
    const total = income.lines
      .slice(1)
      .map((line) => Number(line.split(";")[4]!.replaceAll('"', "").replace(",", "")))
      .reduce((sum, value) => sum + value, 0);
    expect(total).toBe(statementTotals(entries).incomeCents);
  });

  it("gera a planilha e não entrega arquivo com consulta incompleta", async () => {
    const request = new NextRequest("https://app.example/extrato/exportar.xlsx?period=90d");
    const workbook = await exportXlsx(request);
    expect(workbook.status).toBe(200);
    expect(workbook.headers.get("content-type")).toContain("spreadsheetml");

    const failing: Record<string, unknown> = {};
    for (const method of ["eq", "gte", "lt", "order", "select"]) failing[method] = () => failing;
    failing.range = async () => ({ data: null, error: { message: "falha" } });
    session.context = { ...context(), supabase: { from: () => failing } };
    expect((await exportXlsx(request)).status).toBe(503);
  });
});
