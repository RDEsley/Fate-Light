import { formatCurrency } from "@/features/mvp/format";

import { percentOf, shareCents } from "./allocation";
import { extraPaymentSavings, isExpensive } from "./debt";
import { planningProfiles, planningRules, type PlanningProfile } from "./rules";

export type DestinationKind = "bills" | "goal" | "investment" | "living" | "reserve";

export type PlanDestination = {
  active: boolean;
  heldCents: number;
  id: string;
  kind: DestinationKind;
  name: string;
  targetCents: number | null;
  /** Meses até o prazo do objetivo, contando o atual; `null` sem prazo. */
  targetMonths: number | null;
};

export type PlanDebt = {
  balanceCents: number;
  id: string;
  installmentCents: number;
  name: string;
  /** Milésimos de ponto percentual ao mês. */
  rate: number;
};

export type PlanInput = {
  amountCents: number;
  billsCents: number;
  debts: PlanDebt[];
  destinations: PlanDestination[];
  overdueCents: number;
  profile: PlanningProfile;
  /** Gasto mensal essencial; `null` quando ainda não há estimativa nem valor informado. */
  spendingCents: number | null;
  variableRevenue: boolean;
  weakRevenueCents: number | null;
};

export type SuggestionRow = {
  cents: number;
  id: string;
  kind: DestinationKind | "free";
  name: string;
  percent: number;
  reasons: string[];
};

export type Suggestion = {
  freeCents: number;
  /** Quanto falta para as contas do período; acima de zero, nada vai para investir. */
  missingCents: number;
  reserveTargetCents: number | null;
  rows: SuggestionRow[];
};

const money = (cents: number) => formatCurrency(cents / 100);

/** "1,4 mês", "3 meses": quanto da reserva já existe em meses de gasto. */
export function monthsCovered(cents: number, monthlyCents: number) {
  const tenths = shareCents(cents, 10, monthlyCents);
  const text = tenths % 10 ? `${Math.floor(tenths / 10)},${tenths % 10}` : String(tenths / 10);
  return `${text} ${tenths < 20 ? "mês" : "meses"}`;
}

export function reserveTarget(
  input: Pick<PlanInput, "profile" | "spendingCents" | "variableRevenue"> & {
    customCents?: number | null;
  },
) {
  const months = planningProfiles[input.profile].reserveMonths;
  const count = input.variableRevenue ? months.variable : months.steady;
  const automatic = input.spendingCents ? input.spendingCents * count : null;
  return { cents: input.customCents ?? automatic, custom: Boolean(input.customCents), count };
}

/**
 * Distribui o valor por prioridade, até acabar: contas, gasto mensal, reserva mínima, dívida
 * cara, reserva até a meta, objetivos e investimentos. O perfil só muda os três últimos passos.
 */
export function recommend(input: PlanInput): Suggestion {
  const profile = planningProfiles[input.profile];
  const active = input.destinations.filter((item) => item.active);
  const byKind = (kind: DestinationKind) => active.find((item) => item.kind === kind);
  const given = new Map<string, { cents: number; reasons: string[] }>();
  let left = Math.max(input.amountCents, 0);

  const give = (destination: PlanDestination | undefined, wanted: number, reason: string) => {
    if (!destination) return 0;
    const cents = Math.min(Math.max(wanted, 0), left);
    if (!cents) return 0;
    const row = given.get(destination.id) ?? { cents: 0, reasons: [] };
    row.cents += cents;
    row.reasons.push(reason);
    given.set(destination.id, row);
    left -= cents;
    return cents;
  };
  const heldAfter = (destination: PlanDestination | undefined) =>
    destination ? destination.heldCents + (given.get(destination.id)?.cents ?? 0) : 0;

  // 1. Contas vencidas e as do período. O que já está separado para elas conta.
  const bills = byKind("bills");
  const billsNeed = Math.max(input.billsCents - (bills?.heldCents ?? 0), 0);
  const overdue = input.overdueCents
    ? `, sendo ${money(input.overdueCents)} de contas vencidas`
    : "";
  const billsGiven = give(
    bills,
    billsNeed,
    `Contas dos próximos ${planningRules.billsHorizonDays} dias somam ${money(input.billsCents)}${overdue}${
      bills?.heldCents ? `; ${money(bills.heldCents)} já estão separados` : ""
    }.`,
  );
  const missingCents = billsNeed - billsGiven;

  const spending = input.spendingCents ?? 0;
  const reserve = byKind("reserve");
  const target = reserveTarget({ ...input, customCents: reserve?.targetCents });

  if (!missingCents || !bills) {
    // 2. Gasto do mês que ainda não virou conta registrada.
    const living = byKind("living");
    const livingNeed = Math.max(spending - input.billsCents, 0);
    give(
      living,
      livingNeed - (living?.heldCents ?? 0),
      input.billsCents
        ? `Seu mês custa ${money(spending)}; tirando as contas já registradas, faltam ${money(livingNeed)}.`
        : `Seu mês custa ${money(spending)}.`,
    );

    // 3. Um mês guardado. Com receita variável, cobre também o que falta em um mês fraco.
    const weakGap =
      input.variableRevenue && input.weakRevenueCents !== null
        ? Math.max(spending - input.weakRevenueCents, 0)
        : 0;
    const minimum = spending * planningRules.minimumReserveMonths + weakGap;
    const minimumCents = target.cents === null ? minimum : Math.min(minimum, target.cents);
    give(
      reserve,
      minimumCents - heldAfter(reserve),
      weakGap
        ? `Primeiro degrau da reserva: um mês de gastos mais ${money(weakGap)}, o que falta em um mês fraco.`
        : `Primeiro degrau da reserva: um mês de gastos, ${money(spending)}.`,
    );

    // 4. Dívida cara custa mais do que qualquer reserva rende: a de maior juro vem primeiro.
    const expensive = input.debts
      .filter((debt) => debt.balanceCents > 0 && isExpensive(debt.rate))
      .sort((a, b) => b.rate - a.rate);
    const reserveOpen = reserve && (target.cents ?? 0) > heldAfter(reserve);
    let debtBudget = reserveOpen ? shareCents(left, profile.debtPercent, 100) : left;
    let debtLeft = 0;
    for (const debt of expensive) {
      const cents = Math.min(debtBudget, debt.balanceCents);
      const savings = cents ? extraPaymentSavings(debt, cents) : null;
      const given = give(
        bills,
        cents,
        `${money(cents)} a mais em ${debt.name}, que cobra ${formatRate(debt.rate)} ao mês${
          savings?.interestCents
            ? `: economiza ${money(savings.interestCents)} em juros e ${savings.months} ${savings.months === 1 ? "mês" : "meses"}`
            : ""
        }.`,
      );
      debtBudget -= given;
      debtLeft += debt.balanceCents - given;
    }

    // 5. Reserva até a meta.
    if (reserve && target.cents) {
      const held = heldAfter(reserve);
      const need = Math.max(target.cents - held, 0);
      const cents = Math.min(need, shareCents(left, profile.reservePercent, 100));
      const reached = spending
        ? `você tem ${monthsCovered(reserve.heldCents, spending)} guardado`
        : `você tem ${money(reserve.heldCents)} guardados`;
      const goal = target.custom ? money(target.cents) : `${target.count} meses`;
      give(
        reserve,
        cents,
        `Para a reserva: ${reached} e a meta é ${goal}${
          input.variableRevenue && !target.custom ? ", maior porque sua receita varia" : ""
        }.`,
      );
    }

    // 6. Objetivos pelo prazo e, sem dívida cara em aberto, investimentos.
    const goalBudget = shareCents(left, profile.investPercent, 100);
    let goalLeft = goalBudget;
    const goals = active
      .filter((item) => item.kind === "goal" && (item.targetCents ?? 0) > item.heldCents)
      .sort((a, b) => (a.targetMonths ?? 9_999) - (b.targetMonths ?? 9_999));
    for (const goal of goals) {
      const need = (goal.targetCents ?? 0) - goal.heldCents;
      const months = Math.max(goal.targetMonths ?? 12, 1);
      const monthly = Math.ceil(need / months);
      goalLeft -= give(
        goal,
        Math.min(monthly, goalLeft),
        `Faltam ${money(need)}${
          goal.targetMonths === null
            ? ""
            : ` em ${months} ${months === 1 ? "mês" : "meses"}: são ${money(monthly)} por mês`
        }.`,
      );
    }
    const reserveReady = !reserve || !target.cents || heldAfter(reserve) >= target.cents;
    if (!debtLeft && spending) {
      give(
        byKind("investment"),
        goalLeft,
        reserveReady
          ? "Contas, mês e reserva estão cobertos."
          : `Parte do que sobra, conforme o perfil ${profile.label}.`,
      );
    }
  }

  const total = Math.max(input.amountCents, 0);
  const rows: SuggestionRow[] = active.map((destination) => {
    const row = given.get(destination.id) ?? { cents: 0, reasons: [] };
    return {
      cents: row.cents,
      id: destination.id,
      kind: destination.kind,
      name: destination.name,
      percent: percentOf(row.cents, total),
      reasons: row.reasons.length
        ? row.reasons
        : [emptyReason(destination, missingCents, spending)],
    };
  });
  rows.push({
    cents: left,
    id: "free",
    kind: "free",
    name: "Livre",
    percent: percentOf(left, total),
    reasons: [left ? "Fica disponível para o que aparecer." : "Nada sobrou desta vez."],
  });
  return { freeCents: left, missingCents, reserveTargetCents: target.cents, rows };
}

function emptyReason(destination: PlanDestination, missingCents: number, spending: number) {
  if (destination.kind === "bills") return "Nenhuma conta em aberto sem dinheiro separado.";
  if (missingCents) return "As contas vêm primeiro e ainda falta dinheiro para elas.";
  if (!spending && destination.kind !== "goal") {
    return "Informe seu gasto mensal para receber uma sugestão.";
  }
  if (destination.targetCents && destination.heldCents >= destination.targetCents) {
    return "A meta já foi alcançada.";
  }
  if (destination.kind === "living") return "O mês já está coberto.";
  return "O valor acabou antes de chegar aqui.";
}

/** 2500 milésimos → "2,5%". */
export function formatRate(rate: number) {
  return `${(rate / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}%`;
}

/** Meses para chegar à meta guardando um valor fixo; `null` quando nunca chega. */
export function monthsToTarget(heldCents: number, targetCents: number, monthlyCents: number) {
  if (heldCents >= targetCents) return 0;
  return monthlyCents > 0 ? Math.ceil((targetCents - heldCents) / monthlyCents) : null;
}
