import {
  buildStatementEntries,
  filterStatementEntries,
  groupStatementByDay,
  parseStatementFilter,
  previousPeriod,
  statementInsights,
  statementTotals,
  type StatementCharge,
  type StatementExpense,
} from "@/features/statement/statement";

const tz = "America/Sao_Paulo";

function charge(overrides: Partial<StatementCharge>): StatementCharge {
  return {
    additional_fee: null,
    additional_fee_is_revenue: true,
    client_id: "c1",
    clients: { name: "Cliente Exemplo" },
    company_revenue: "1000.00",
    description: "Gestão de tráfego",
    id: "ch1",
    media_budget: null,
    paid_at: "2026-12-10T15:00:00.000Z",
    payment_method: "Pix",
    ...overrides,
  };
}

function expense(overrides: Partial<StatementExpense>): StatementExpense {
  return {
    amount: "200.00",
    category: "software",
    clients: null,
    company_paid_amount: null,
    description: "Ferramenta",
    expense_scope: "company",
    id: "ex1",
    outside_payer: null,
    outside_source: null,
    paid_at: "2026-12-11T15:00:00.000Z",
    paid_by_company: true,
    payment_method: "Cartão",
    ...overrides,
  };
}

describe("extrato", () => {
  it("separa receita própria de verba de mídia e repasse", () => {
    const entries = buildStatementEntries(
      [
        charge({
          additional_fee: "50.00",
          additional_fee_is_revenue: false,
          media_budget: "500.00",
        }),
      ],
      [],
      tz,
    );
    expect(entries.map((entry) => [entry.kind, entry.cents])).toEqual([
      ["income", 100_000],
      ["passthrough", 55_000],
    ]);
    expect(statementTotals(entries)).toMatchObject({
      incomeCents: 100_000,
      passthroughCents: 55_000,
      resultCents: 100_000,
    });
  });

  it("pagamento dividido gera a parte da empresa e a parte por fora", () => {
    const entries = buildStatementEntries(
      [],
      [
        expense({
          amount: "3000.00",
          company_paid_amount: "2500.00",
          outside_payer: "Pessoa Exemplo",
          outside_source: "loan",
        }),
      ],
      tz,
    );
    expect(entries.map((entry) => [entry.kind, entry.cents])).toEqual([
      ["expense", 250_000],
      ["outside", 50_000],
    ]);
    expect(entries[1]?.note).toBe("Empréstimo de Pessoa Exemplo");
    // Só a parte da empresa sai do saldo, a mesma regra do painel.
    expect(statementTotals(entries).resultCents).toBe(-250_000);
    expect(statementInsights(entries, null).loans).toEqual([
      { cents: 50_000, label: "Empréstimo de Pessoa Exemplo", share: 1 },
    ]);
  });

  it("despesa paga por fora não mexe no saldo", () => {
    const entries = buildStatementEntries(
      [],
      [expense({ outside_source: "personal", paid_by_company: false })],
      tz,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]?.kind).toBe("outside");
    expect(statementTotals(entries)).toMatchObject({ outsideCents: 20_000, resultCents: 0 });
  });

  it("marca gasto pessoal pago pela empresa", () => {
    const entries = buildStatementEntries([], [expense({ expense_scope: "personal" })], tz);
    expect(entries[0]?.note).toBe("Gasto pessoal pago pela conta da empresa");
    expect(statementInsights(entries, null).personalFromCompanyCents).toBe(20_000);
  });

  it("agrupa por dia no fuso do workspace, mais recente primeiro", () => {
    const entries = buildStatementEntries(
      // 01h UTC do dia 11 ainda é dia 10 em São Paulo.
      [charge({ paid_at: "2026-12-11T01:00:00.000Z" })],
      [expense({})],
      tz,
    );
    const days = groupStatementByDay(entries);
    expect(days.map((day) => [day.date, day.netCents])).toEqual([
      ["2026-12-11", -20_000],
      ["2026-12-10", 100_000],
    ]);
  });

  it("filtra por tipo e busca sem acento", () => {
    const entries = buildStatementEntries(
      [charge({ media_budget: "100.00" })],
      [expense({ description: "Café" })],
      tz,
    );
    expect(filterStatementEntries(entries, "in", "").map((entry) => entry.kind)).toEqual([
      "income",
    ]);
    expect(filterStatementEntries(entries, "aside", "").map((entry) => entry.kind)).toEqual([
      "passthrough",
    ]);
    expect(filterStatementEntries(entries, "all", "cafe")).toHaveLength(1);
    expect(parseStatementFilter("x")).toBe("all");
  });

  it("calcula o período anterior de mesmo tamanho", () => {
    expect(previousPeriod("2026-12-01", "2026-12-30")).toEqual({
      end: "2026-11-30",
      start: "2026-11-01",
    });
  });

  it("compara com o período anterior e calcula a margem", () => {
    const current = buildStatementEntries([charge({})], [expense({})], tz);
    const previous = buildStatementEntries([charge({ company_revenue: "500.00" })], [], tz);
    const insights = statementInsights(current, previous);
    expect(insights.margin).toBe(0.8);
    expect(insights.previous?.resultCents).toBe(50_000);
    expect(insights.topClients[0]).toEqual({ cents: 100_000, label: "Cliente Exemplo", share: 1 });
  });
});
