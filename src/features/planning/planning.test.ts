import { describe, expect, it } from "vitest";

import { rebalance, remainingCents } from "./allocation";
import { extraPaymentSavings, forecastPayoff } from "./debt";
import { completeMonths, estimateRevenue, estimateSpending } from "./history";
import { nextStep } from "./next-step";
import { monthsToTarget, recommend, type PlanDestination, type PlanInput } from "./recommend";

const destination = (
  kind: PlanDestination["kind"],
  extra: Partial<PlanDestination> = {},
): PlanDestination => ({
  active: true,
  heldCents: 0,
  id: kind,
  kind,
  name: kind,
  targetCents: null,
  targetMonths: null,
  ...extra,
});

const base: PlanInput = {
  amountCents: 1_000_000,
  billsCents: 100_000,
  debts: [],
  destinations: [
    destination("bills"),
    destination("living"),
    destination("reserve"),
    destination("investment"),
  ],
  overdueCents: 0,
  profile: "balanced",
  spendingCents: 200_000,
  variableRevenue: false,
  weakRevenueCents: null,
};

const sum = (input: PlanInput) =>
  recommend(input).rows.reduce((total, row) => total + row.cents, 0);
const cents = (input: PlanInput, id: string) =>
  recommend(input).rows.find((row) => row.id === id)?.cents;

describe("recomendação", () => {
  it("segue a ordem de prioridade e fecha em centavos", () => {
    expect(cents(base, "bills")).toBe(100_000);
    expect(cents(base, "living")).toBe(100_000);
    // Um mês (200.000) e 60% do que resta (600.000), até a meta de 4 meses.
    expect(cents(base, "reserve")).toBe(560_000);
    expect(cents(base, "investment")).toBe(120_000);
    expect(cents(base, "free")).toBe(120_000);
    expect(sum(base)).toBe(base.amountCents);
  });

  it("sem dinheiro para as contas não sugere mais nada e diz quanto falta", () => {
    const short = { ...base, amountCents: 60_000, overdueCents: 30_000 };
    const result = recommend(short);
    expect(result.missingCents).toBe(40_000);
    expect(result.rows.filter((row) => row.cents > 0).map((row) => row.id)).toEqual(["bills"]);
  });

  it("desconta o que já está separado", () => {
    const held = {
      ...base,
      destinations: [destination("bills", { heldCents: 100_000 }), ...base.destinations.slice(1)],
    };
    expect(cents(held, "bills")).toBe(0);
  });

  it("sem histórico cobre só as contas e deixa o resto livre", () => {
    const unknown = { ...base, spendingCents: null };
    expect(cents(unknown, "bills")).toBe(100_000);
    expect(cents(unknown, "free")).toBe(900_000);
  });

  it("receita variável pede uma reserva maior e cobre o mês fraco", () => {
    const variable = { ...base, variableRevenue: true, weakRevenueCents: 150_000 };
    const result = recommend(variable);
    expect(result.reserveTargetCents).toBe(1_600_000);
    expect(cents({ ...variable, amountCents: 450_000 }, "reserve")).toBe(250_000);
  });

  it("dívida cara recebe pagamento extra e segura o investimento", () => {
    const debts = [
      { balanceCents: 2_000_000, id: "a", installmentCents: 200_000, name: "Cartão", rate: 9_000 },
      { balanceCents: 500_000, id: "b", installmentCents: 50_000, name: "Barata", rate: 900 },
    ];
    const withDebt = { ...base, debts };
    expect(cents(withDebt, "bills")).toBe(100_000 + 480_000);
    expect(cents(withDebt, "investment")).toBe(0);
    expect(sum(withDebt)).toBe(base.amountCents);
  });

  it("dívida sem juros altos não muda a divisão", () => {
    const debts = [
      { balanceCents: 500_000, id: "b", installmentCents: 50_000, name: "Barata", rate: 1_999 },
    ];
    expect(recommend({ ...base, debts })).toEqual(recommend(base));
  });

  it("com as metas completas, o que sobra vai para investir e ficar livre", () => {
    const complete = {
      ...base,
      destinations: [
        destination("bills", { heldCents: 100_000 }),
        destination("living", { heldCents: 100_000 }),
        destination("reserve", { heldCents: 800_000 }),
        destination("investment"),
        destination("goal", { heldCents: 50_000, targetCents: 50_000 }),
      ],
    };
    expect(recommend(complete).rows.map((row) => row.cents)).toEqual([
      0, 0, 0, 500_000, 0, 500_000,
    ]);
  });

  it("divide o objetivo pelo prazo", () => {
    const goal = destination("goal", { targetCents: 120_001, targetMonths: 3 });
    const input = { ...base, destinations: [...base.destinations, goal] };
    expect(cents(input, "goal")).toBe(40_001);
    expect(sum(input)).toBe(base.amountCents);
  });

  it("o perfil nunca muda as contas nem o gasto do mês", () => {
    for (const profile of ["cautious", "balanced", "growth"] as const) {
      expect(cents({ ...base, profile }, "bills")).toBe(100_000);
      expect(cents({ ...base, profile }, "living")).toBe(100_000);
      expect(sum({ ...base, profile })).toBe(base.amountCents);
    }
  });

  it("aceita um centavo, zero e destino desativado", () => {
    expect(cents({ ...base, amountCents: 1 }, "bills")).toBe(1);
    expect(sum({ ...base, amountCents: 0 })).toBe(0);
    const withoutReserve = {
      ...base,
      destinations: base.destinations.map((item) =>
        item.kind === "reserve" ? { ...item, active: false } : item,
      ),
    };
    expect(cents(withoutReserve, "reserve")).toBeUndefined();
    expect(sum(withoutReserve)).toBe(base.amountCents);
  });

  it("fecha em centavos com valores quebrados", () => {
    for (const amountCents of [1, 99, 100_001, 333_333, 777_777, 1_234_567]) {
      expect(sum({ ...base, amountCents })).toBe(amountCents);
    }
  });
});

describe("próximo passo", () => {
  const context = {
    availableCents: 1_000_000,
    checkedDaysAgo: 1,
    firstBill: { description: "Aluguel", dueLabel: "amanhã" },
    receivableCents: 50_000,
  };

  it("avisa quando há mais separado do que na conta", () => {
    expect(nextStep(base, { ...context, availableCents: -100 }).tone).toBe("warning");
  });

  it("sem dinheiro para as contas, mostra a primeira e o que há a receber", () => {
    const step = nextStep(base, { ...context, availableCents: 40_000 });
    expect(step.title).toContain("Faltam");
    expect(step.text).toContain("Aluguel");
    expect(step.text).toContain("a receber");
  });

  it("com dinheiro, conta vencida vem antes de separar", () => {
    expect(nextStep({ ...base, overdueCents: 5_000 }, context).title).toContain("vencidas");
  });

  it("pede nova conferência depois de 30 dias", () => {
    expect(nextStep(base, { ...context, checkedDaysAgo: 31 }).title).toContain("saldo");
  });

  it("avisa sobre a dívida que não diminui", () => {
    const debts = [
      { balanceCents: 100_000, id: "a", installmentCents: 1_000, name: "Cartão", rate: 9_000 },
    ];
    expect(nextStep({ ...base, debts }, context).title).toContain("Cartão");
  });

  it("sem nada a fazer, diz que está tudo em dia", () => {
    const covered = { ...base, billsCents: 0, destinations: [] };
    expect(nextStep(covered, context).tone).toBe("ok");
  });
});

describe("ajuste", () => {
  const rows = [
    { cents: 30, id: "contas", locked: false, weight: 30 },
    { cents: 30, id: "reserva", locked: false, weight: 30 },
    { cents: 25, id: "investir", locked: true, weight: 10 },
    { cents: 30, id: "livre", locked: false, weight: 30 },
  ];
  const values = (total: number, list = rows) => rebalance(total, list).map((row) => row.cents);

  it("tira primeiro do livre e deixa as contas por último", () => {
    expect(values(100)).toEqual([30, 30, 25, 15]);
    expect(values(75)).toEqual([30, 20, 25, 0]);
    expect(values(45)).toEqual([20, 0, 25, 0]);
  });

  it("o que sobra vai para o livre, e o total sempre fecha", () => {
    expect(values(120)).toEqual([30, 30, 25, 35]);
    for (const total of [25, 26, 77, 101, 999]) {
      expect(remainingCents(total, rebalance(total, rows))).toBe(0);
    }
  });

  it("avisa quando os travados passam do total", () => {
    const next = rebalance(20, rows);
    expect(next.map((row) => row.cents)).toEqual([0, 0, 25, 0]);
    expect(remainingCents(20, next)).toBe(-5);
  });

  it("com tudo travado, mostra quanto falta", () => {
    const locked = rows.map((row) => ({ ...row, locked: true }));
    expect(remainingCents(200, rebalance(200, locked))).toBe(85);
  });
});

describe("dívida", () => {
  it("prevê a quitação com juros", () => {
    expect(forecastPayoff(100_000, 0, 25_000)).toEqual({ interestCents: 0, months: 4 });
    expect(forecastPayoff(100_000, 2_000, 25_000)).toEqual({ interestCents: 5_307, months: 5 });
  });

  it("parcela que não cobre os juros não quita", () => {
    expect(forecastPayoff(100_000, 2_000, 2_000)).toBeNull();
  });

  it("mostra a economia do pagamento extra", () => {
    const debt = { balanceCents: 100_000, installmentCents: 25_000, rate: 2_000 };
    const savings = extraPaymentSavings(debt, 50_000);
    expect(savings?.months).toBe(2);
    expect(savings?.interestCents).toBeGreaterThan(0);
  });
});

describe("histórico", () => {
  const months = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];

  it("usa a mediana e ignora os meses antes do primeiro registro", () => {
    const entries = [
      { cents: 100, month: "2026-09" },
      { cents: 900, month: "2026-10" },
      { cents: 200, month: "2026-11" },
      { cents: 999, month: "2027-01" },
    ];
    expect(completeMonths(entries, months)).toEqual([100, 900, 200, 0]);
    expect(estimateSpending(entries, months)).toEqual({
      months: 4,
      typicalCents: 150,
      weak: false,
    });
  });

  it("avisa que a estimativa é fraca com menos de três meses", () => {
    expect(estimateSpending([{ cents: 100, month: "2026-11" }], months).weak).toBe(true);
    expect(estimateSpending([], months).typicalCents).toBeNull();
  });

  it("reconhece receita variável", () => {
    const entries = (values: number[]) =>
      values.map((cents, index) => ({ cents, month: months[index] }));
    expect(estimateRevenue(entries([100, 100, 110, 95, 100, 105]), months).variable).toBe(false);
    expect(estimateRevenue(entries([20, 300, 100, 40, 250, 120]), months)).toMatchObject({
      variable: true,
      weakCents: 40,
    });
  });
});

it("conta os meses até a meta", () => {
  expect(monthsToTarget(0, 100, 30)).toBe(4);
  expect(monthsToTarget(100, 100, 0)).toBe(0);
  expect(monthsToTarget(0, 100, 0)).toBeNull();
});
