import { isoDateOfInstant } from "./format";
import { persistedToCents } from "./money";

export type DueBucket = { cents: number; count: number };

export type DueSummary = {
  overdue: DueBucket;
  paidThisMonthCents: number;
  /**
   * Receita própria de cada total, quando as linhas a informam (Cobranças). O total principal
   * é o bruto, que é o que o cliente paga; a receita própria é o número do painel (ADR-0001).
   */
  revenueCents?: { overdue: number; paidThisMonth: number; upcoming: number };
  upcoming: DueBucket;
};

type Amount = number | string | null | undefined;
/** `revenue` é opcional: Despesas não separa receita própria. */
type DueRow = { amount: Amount; due_date: string | null; revenue?: Amount };
type PaidRow = { amount: Amount; paid_at: string | null; revenue?: Amount };

/**
 * Resumo do topo de Cobranças e Despesas: quanto venceu, quanto está por vencer e quanto foi
 * pago no mês corrente. A soma é feita em centavos inteiros, nunca em reais com ponto flutuante.
 * `paid_at` é instante UTC: o mês é o do fuso do workspace, não o da string ISO.
 */
export function summarizeDue(
  pending: DueRow[],
  paid: PaidRow[],
  today: string,
  timeZone: string,
): DueSummary {
  const overdue = { cents: 0, count: 0 };
  const upcoming = { cents: 0, count: 0 };
  const revenue = { overdue: 0, paidThisMonth: 0, upcoming: 0 };
  const hasRevenue = [...pending, ...paid].some((row) => row.revenue !== undefined);
  for (const row of pending) {
    // Sem data prevista (ADR-0032) não venceu: soma no que está a receber.
    const late = row.due_date !== null && row.due_date < today;
    const bucket = late ? overdue : upcoming;
    bucket.count += 1;
    bucket.cents += persistedToCents(row.amount) ?? 0;
    revenue[late ? "overdue" : "upcoming"] += persistedToCents(row.revenue) ?? 0;
  }
  const month = today.slice(0, 7);
  let paidThisMonthCents = 0;
  for (const row of paid) {
    if (!row.paid_at || isoDateOfInstant(row.paid_at, timeZone).slice(0, 7) !== month) continue;
    paidThisMonthCents += persistedToCents(row.amount) ?? 0;
    revenue.paidThisMonth += persistedToCents(row.revenue) ?? 0;
  }
  return hasRevenue
    ? { overdue, paidThisMonthCents, revenueCents: revenue, upcoming }
    : { overdue, paidThisMonthCents, upcoming };
}

/**
 * Primeiro instante que pode cair no mês corrente em qualquer fuso: um dia de folga antes do
 * dia 1 em UTC. O corte exato é feito depois, por `summarizeDue`.
 */
export function paidSinceForMonth(today: string) {
  const start = new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - 1);
  return start.toISOString();
}
