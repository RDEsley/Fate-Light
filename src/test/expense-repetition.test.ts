import { describe, expect, it } from "vitest";

import { suggestRepetitions, type RepeatableExpense } from "@/features/mvp/expense-repetition";

const today = "2026-06-10";
let sequence = 0;
const expense = (due_date: string, values: Partial<RepeatableExpense> = {}): RepeatableExpense => ({
  amount: 100,
  client_id: null,
  description: "Recarga de créditos",
  due_date,
  id: `e${(sequence += 1)}`,
  recurrence_active: false,
  recurrence_group_id: null,
  status: "paid",
  ...values,
});
const monthly = ["2026-04-05", "2026-05-06", "2026-06-04"];

describe("sugestão de recorrência", () => {
  it("reconhece o intervalo mensal com grafias diferentes do mesmo nome", () => {
    const names = ["Recarga de créditos", "recarga de creditos", "Recarga  de Créditos"];
    const suggestions = suggestRepetitions(
      monthly.map((date, index) => expense(date, { description: names[index] })),
      new Set(),
      today,
    );
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({ frequency: "monthly", occurrences: 3, pendingId: null });
  });

  it("não sugere com valores ou intervalos irregulares", () => {
    const uneven = [100, 100, 900].map((amount, index) => expense(monthly[index]!, { amount }));
    expect(suggestRepetitions(uneven, new Set(), today)).toEqual([]);
    const irregular = ["2026-04-05", "2026-04-09", "2026-06-04"].map((date) => expense(date));
    expect(suggestRepetitions(irregular, new Set(), today)).toEqual([]);
  });

  it("respeita a dispensa, a série já ativa e o que parou de acontecer", () => {
    const rows = monthly.map((date) => expense(date));
    const signature = suggestRepetitions(rows, new Set(), today)[0]!.signature;
    expect(suggestRepetitions(rows, new Set([signature]), today)).toEqual([]);
    const running = expense("2026-07-04", { recurrence_active: true, recurrence_group_id: "g" });
    expect(suggestRepetitions([...rows, running], new Set(), today)).toEqual([]);
    expect(suggestRepetitions(rows, new Set(), "2026-12-01")).toEqual([]);
  });

  it("não mistura clientes diferentes", () => {
    const rows = monthly.map((date, index) => expense(date, { client_id: `c${index}` }));
    expect(suggestRepetitions(rows, new Set(), today)).toEqual([]);
  });
});
