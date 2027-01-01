import { persistedToCents } from "./money";

export type DueBucket = { cents: number; count: number };

export type DueSummary = {
  overdue: DueBucket;
  paidCents: number;
  /**
   * Receita própria de cada total, quando as linhas a informam (Cobranças). O total principal
   * é o bruto, que é o que o cliente paga; a receita própria é o número do painel (ADR-0001).
   */
  revenueCents?: { overdue: number; paid: number; upcoming: number };
  upcoming: DueBucket;
};

type Amount = number | string | null | undefined;
/** `revenue` é opcional: Despesas não separa receita própria. */
type DueRow = { amount: Amount; due_date: string | null; revenue?: Amount };
type PaidRow = { amount: Amount; revenue?: Amount };

/**
 * Resumo do topo de Cobranças e Despesas: quanto venceu, quanto está por vencer e quanto foi
 * pago. As linhas já chegam com o período e os filtros da lista. A soma é feita em centavos
 * inteiros, nunca em reais com ponto flutuante.
 */
export function summarizeDue(pending: DueRow[], paid: PaidRow[], today: string): DueSummary {
  const overdue = { cents: 0, count: 0 };
  const upcoming = { cents: 0, count: 0 };
  const revenue = { overdue: 0, paid: 0, upcoming: 0 };
  const hasRevenue = [...pending, ...paid].some((row) => row.revenue !== undefined);
  for (const row of pending) {
    // Sem data prevista (ADR-0032) não venceu: soma no que está a receber.
    const late = row.due_date !== null && row.due_date < today;
    const bucket = late ? overdue : upcoming;
    bucket.count += 1;
    bucket.cents += persistedToCents(row.amount) ?? 0;
    revenue[late ? "overdue" : "upcoming"] += persistedToCents(row.revenue) ?? 0;
  }
  let paidCents = 0;
  for (const row of paid) {
    paidCents += persistedToCents(row.amount) ?? 0;
    revenue.paid += persistedToCents(row.revenue) ?? 0;
  }
  return hasRevenue
    ? { overdue, paidCents, revenueCents: revenue, upcoming }
    : { overdue, paidCents, upcoming };
}
