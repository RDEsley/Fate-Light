import { describe, expect, it } from "vitest";

import { splitCents, spreadAdjustment, spreadEntries } from "@/features/dashboard/spread";

const expense = {
  amount: "1000.00",
  company_paid_amount: null,
  due_date: "2026-03-10",
  paid_at: "2026-03-10T15:00:00.000Z",
  paid_by_company: true,
  recurrence_frequency: "annual",
};
const zone = "America/Sao_Paulo";

describe("despesas diluídas pelos meses", () => {
  it("divide em centavos sem perder a sobra", () => {
    const parts = splitCents(100_000, 12);
    expect(parts.reduce((total, value) => total + value, 0)).toBe(100_000);
    expect(Math.max(...parts) - Math.min(...parts)).toBe(1);
  });

  it("tira o pagamento do mês e deixa só a parte dele", () => {
    const entries = spreadEntries([expense], zone);
    expect(spreadAdjustment(entries, "2026-03-01", "2026-03-31")).toBe(8334 - 100_000);
    expect(spreadAdjustment(entries, "2026-12-01", "2026-12-31")).toBe(8333);
    expect(spreadAdjustment(entries, "2027-03-01", "2027-03-31")).toBe(0);
    // No período inteiro coberto, diluir não muda o total.
    expect(spreadAdjustment(entries, "2026-03-01", "2027-02-28")).toBe(0);
  });

  it("usa só a parte paga pela empresa e ignora mensais e avulsas", () => {
    const split = spreadEntries([{ ...expense, company_paid_amount: 600 }], zone);
    expect(spreadAdjustment(split, "2026-03-01", "2026-03-31")).toBe(5000 - 60_000);
    expect(spreadEntries([{ ...expense, paid_by_company: false }], zone)).toEqual([]);
    expect(spreadEntries([{ ...expense, recurrence_frequency: "monthly" }], zone)).toEqual([]);
    expect(spreadEntries([{ ...expense, recurrence_frequency: null }], zone)).toEqual([]);
  });
});
