import type { CashForecast } from "@/features/dashboard/forecast";

export type MonthOutlook = {
  /** O que a previsão de caixa ainda espera até o fim do mês. */
  expectedCents: { in: number; out: number };
  /** Atrasados não entram no resultado: ninguém sabe se chegam neste mês (ADR-0035). */
  lateInCents: number;
  lateOutCents: number;
  month: string;
  paidCents: number;
  receivedCents: number;
  resultCents: number;
};

/** Como o mês deve fechar: o que já passou pela conta mais o que a previsão ainda espera. */
export function monthOutlook(
  settled: { expensesCents: number; revenueCents: number },
  forecast: CashForecast,
): MonthOutlook | null {
  const [current] = forecast.months;
  if (!current) return null;
  return {
    expectedCents: { in: current.inCents, out: current.outCents },
    lateInCents: forecast.overdue.inCents,
    lateOutCents: forecast.overdue.outCents,
    month: current.month,
    paidCents: settled.expensesCents,
    receivedCents: settled.revenueCents,
    resultCents: settled.revenueCents + current.inCents - settled.expensesCents - current.outCents,
  };
}
