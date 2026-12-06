import { isoDateOfInstant } from "./format";
import { persistedToCents } from "./money";

export type DueBucket = { cents: number; count: number };

export type DueSummary = {
  overdue: DueBucket;
  paidThisMonthCents: number;
  upcoming: DueBucket;
};

type Amount = number | string | null | undefined;

/**
 * Resumo do topo de Cobranças e Despesas: quanto venceu, quanto está por vencer e quanto foi
 * pago no mês corrente. A soma é feita em centavos inteiros, nunca em reais com ponto flutuante.
 * `paid_at` é instante UTC: o mês é o do fuso do workspace, não o da string ISO.
 */
export function summarizeDue(
  pending: { amount: Amount; due_date: string | null }[],
  paid: { amount: Amount; paid_at: string | null }[],
  today: string,
  timeZone: string,
): DueSummary {
  const overdue = { cents: 0, count: 0 };
  const upcoming = { cents: 0, count: 0 };
  for (const row of pending) {
    // Sem data prevista (ADR-0032) não venceu: soma no que está a receber.
    const bucket = row.due_date !== null && row.due_date < today ? overdue : upcoming;
    bucket.count += 1;
    bucket.cents += persistedToCents(row.amount) ?? 0;
  }
  const month = today.slice(0, 7);
  let paidThisMonthCents = 0;
  for (const row of paid) {
    if (!row.paid_at || isoDateOfInstant(row.paid_at, timeZone).slice(0, 7) !== month) continue;
    paidThisMonthCents += persistedToCents(row.amount) ?? 0;
  }
  return { overdue, paidThisMonthCents, upcoming };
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
