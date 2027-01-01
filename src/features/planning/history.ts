import { planningRules } from "./rules";

export type MonthAmount = { cents: number; month: string };

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** Primeiro quartil: o mês fraco, sem se prender ao pior mês isolado. */
export function weakMonth(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 4)];
}

/**
 * Meses completos, do primeiro com registro até o anterior ao atual. Mês sem registro no meio
 * conta como zero; antes do primeiro registro não há o que medir.
 */
export function completeMonths(entries: MonthAmount[], months: string[]): number[] {
  const totals = new Map<string, number>();
  for (const entry of entries) {
    totals.set(entry.month, (totals.get(entry.month) ?? 0) + entry.cents);
  }
  const first = months.findIndex((month) => totals.has(month));
  return first < 0 ? [] : months.slice(first).map((month) => totals.get(month) ?? 0);
}

export type SpendingEstimate = { months: number; typicalCents: number | null; weak: boolean };

/** Gasto mensal pela mediana: um mês fora do comum não muda o plano. */
export function estimateSpending(entries: MonthAmount[], months: string[]): SpendingEstimate {
  const values = completeMonths(entries, months);
  return {
    months: values.length,
    typicalCents: median(values),
    weak: values.length < planningRules.solidHistoryMonths,
  };
}

export type RevenueEstimate = {
  months: number;
  typicalCents: number | null;
  /** O mês fraco fica bem abaixo do típico; o plano passa a usar o mês fraco. */
  variable: boolean;
  weakCents: number | null;
};

export function estimateRevenue(entries: MonthAmount[], months: string[]): RevenueEstimate {
  const values = completeMonths(entries, months);
  const typicalCents = median(values);
  const weakCents = weakMonth(values);
  const variable =
    values.length >= planningRules.solidHistoryMonths &&
    typicalCents !== null &&
    weakCents !== null &&
    (typicalCents - weakCents) * 100 >= typicalCents * planningRules.variableDropPercent &&
    typicalCents > 0;
  return { months: values.length, typicalCents, variable, weakCents };
}
