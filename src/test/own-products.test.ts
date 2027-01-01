import { describe, expect, it } from "vitest";

import { toAlertRows } from "@/features/alerts/board";
import {
  paymentDate,
  pendingRevenueMonths,
  summarizeProduct,
  type ProductRevenue,
} from "@/features/products/product";
import { buildStatementEntries } from "@/features/statement/statement";
import { parseUndoToken, undoToken } from "@/features/undo/token";

const zone = "America/Sao_Paulo";
const revenue = (month: string, company_revenue: number): ProductRevenue => ({
  additional_fee: 0,
  additional_fee_is_revenue: true,
  company_revenue,
  product_month: month,
});

describe("resumo do produto próprio", () => {
  const rows = [
    revenue("2026-01-01", 100),
    revenue("2026-02-01", 300.1),
    revenue("2026-04-01", 200),
    revenue("2026-05-01", 9999),
  ];
  const costs = [
    {
      amount: 50,
      company_paid_amount: null,
      paid_at: "2026-02-10T15:00:00.000Z",
      paid_by_company: true,
    },
    {
      amount: 80,
      company_paid_amount: 30,
      paid_at: "2026-02-10T15:00:00.000Z",
      paid_by_company: true,
    },
    { amount: 70, company_paid_amount: null, paid_at: null, paid_by_company: true },
  ];

  it("usa só meses encerrados na média e conta o mês vazio do meio como zero", () => {
    const summary = summarizeProduct(rows, costs, "2026-05-10", zone);
    expect(summary.averageMonths).toBe(4);
    expect(summary.averageCents).toBe(Math.round((10_000 + 30_010 + 0 + 20_000) / 4));
    expect(summary.best?.month).toBe("2026-02-01");
    expect(summary.worst).toMatchObject({ month: "2026-03-01", revenueCents: 0 });
    expect(summary.range).toEqual({ highCents: 30_010, lowCents: 0 });
  });

  it("soma só o custo pago pela empresa", () => {
    const summary = summarizeProduct(rows, costs, "2026-05-10", zone);
    expect(summary.totalCostCents).toBe(8000);
    expect(summary.resultCents).toBe(summary.totalRevenueCents - 8000);
  });

  it("não trata como zero o último mês ainda sem registro", () => {
    const history = [revenue("2026-03-01", 100), revenue("2026-04-01", 100)];
    expect(summarizeProduct(history, [], "2026-06-02", zone).averageCents).toBe(10_000);
    const skipped = new Set(["2026-05-01"]);
    expect(summarizeProduct(history, [], "2026-06-02", zone, skipped).averageMonths).toBe(3);
  });

  it("sem receita, não inventa média", () => {
    expect(summarizeProduct([], [], "2026-05-10", zone)).toMatchObject({
      averageCents: null,
      best: null,
      range: null,
    });
  });
});

describe("lembrete de registrar a receita", () => {
  const product = {
    created_at: "2026-01-01T12:00:00.000Z",
    id: "p",
    payment_day: 31,
    started_on: null,
    status: "active",
  };

  it("ajusta o dia aos meses curtos", () => {
    expect(paymentDate("2026-02-01", 31)).toBe("2026-02-28");
    expect(paymentDate("2026-03-01", 5)).toBe("2026-03-05");
  });

  it("pede o mês atual só depois do dia, e o anterior se ficou para trás", () => {
    const months = (settled: string[], today: string) =>
      pendingRevenueMonths(product, new Set(settled), today, zone).map(({ month }) => month);
    expect(months([], "2026-03-30")).toEqual(["2026-02-01"]);
    expect(months([], "2026-03-31")).toEqual(["2026-02-01", "2026-03-01"]);
    expect(months(["2026-02-01", "2026-03-01"], "2026-03-31")).toEqual([]);
  });

  it("não cobra meses de antes do produto, nem produto pausado ou sem dia", () => {
    const at = (values: Partial<typeof product>) =>
      pendingRevenueMonths(
        { ...product, ...values } as typeof product,
        new Set(),
        "2026-03-31",
        zone,
      );
    expect(at({ created_at: "2026-03-15T12:00:00.000Z" })).toHaveLength(1);
    expect(at({ status: "paused" })).toEqual([]);
    expect(
      pendingRevenueMonths({ ...product, payment_day: null }, new Set(), "2026-03-31", zone),
    ).toEqual([]);
  });

  it("chega à central sem valor", () => {
    const [row] = toAlertRows(
      [
        {
          date: "2026-03-05",
          href: "/produtos/p" as never,
          id: "product-p-2026-03-01",
          meta: "Sistema X",
          severity: "warning",
          source: "product",
          subject: "Registrar a receita de março de 2026",
          title: "Registrar a receita de março de 2026: Sistema X",
        },
      ],
      "2026-03-05",
    );
    expect(row).toMatchObject({ amount: null, source: "product" });
  });
});

describe("receita do produto nas outras telas", () => {
  it("usa o nome do produto no extrato", () => {
    const [entry] = buildStatementEntries(
      [
        {
          additional_fee: 0,
          additional_fee_is_revenue: true,
          client_id: null,
          clients: null,
          company_revenue: 120,
          description: "Receita de 03/2026",
          id: "c",
          media_budget: 0,
          own_products: { name: "Sistema X" },
          paid_at: "2026-03-10T12:00:00.000Z",
          payment_method: "Pix",
        },
      ],
      [],
      zone,
    );
    expect(entry).toMatchObject({ cents: 12_000, kind: "income", title: "Sistema X" });
  });

  it("desfaz o mês sem receita pelo token do aviso", () => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    expect(parseUndoToken(undoToken("product-skip", id, "2026-03"))).toEqual({
      extra: "2026-03",
      id,
      kind: "product-skip",
    });
  });
});
