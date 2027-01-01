import { addDays } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";

type Amount = number | string | null | undefined;

export type AgendaChargeRow = {
  /** Nulo só na receita de produto próprio, que já nasce paga e não entra na agenda. */
  client_id: string | null;
  client_services: { status: string } | null;
  due_date: string | null;
  gross_total: Amount;
};

export type AgendaExpenseRow = { amount: Amount; due_date: string };

export type AgendaMoney = {
  /** Cobranças vencidas: o que os clientes devem, e quantos clientes devem. */
  overdueReceivable: { cents: number; clients: number };
  /** Cobranças que vencem de hoje até sete dias à frente. */
  weekReceivable: { cents: number; count: number };
  /** Despesas que vencem de hoje até sete dias à frente, e o que já venceu sem pagar. */
  weekPayable: { cents: number; count: number; overdueCents: number };
};

/**
 * Os três valores do topo da agenda do painel, em centavos inteiros. As janelas são as dos
 * filtros de destino — "Vencidas" e "Próximos 7 dias" em Cobranças e Despesas —, para o número
 * e a lista aberta pelo clique nunca se contradizerem. Valores brutos: é o que o cliente paga.
 *
 * Como em Alertas e na lista de clientes, ficam de fora a cobrança de serviço pausado
 * (ADR-0015), a de R$ 0 e a sem data prevista (ADR-0032), que não vence.
 */
export function agendaMoney(
  charges: AgendaChargeRow[],
  expenses: AgendaExpenseRow[],
  today: string,
): AgendaMoney {
  const weekEnd = addDays(today, 7);
  const debtors = new Set<string>();
  const money: AgendaMoney = {
    overdueReceivable: { cents: 0, clients: 0 },
    weekPayable: { cents: 0, count: 0, overdueCents: 0 },
    weekReceivable: { cents: 0, count: 0 },
  };
  for (const charge of charges) {
    const cents = persistedToCents(charge.gross_total) ?? 0;
    if (!charge.due_date || cents <= 0 || charge.client_services?.status === "paused") continue;
    if (charge.due_date < today) {
      money.overdueReceivable.cents += cents;
      if (charge.client_id) debtors.add(charge.client_id);
    } else if (charge.due_date <= weekEnd) {
      money.weekReceivable.cents += cents;
      money.weekReceivable.count += 1;
    }
  }
  money.overdueReceivable.clients = debtors.size;
  for (const expense of expenses) {
    const cents = persistedToCents(expense.amount) ?? 0;
    if (expense.due_date < today) {
      money.weekPayable.overdueCents += cents;
    } else if (expense.due_date <= weekEnd) {
      money.weekPayable.cents += cents;
      money.weekPayable.count += 1;
    }
  }
  return money;
}

/**
 * Linhas da agenda do painel. Os atrasados vêm primeiro, mas sem tomar todas as vagas: com
 * muitos atrasos, o que vence nesta semana sumia do painel. Até duas vagas ficam para a semana
 * quando há o que mostrar nela; sobrando vaga, ela volta para os atrasados.
 */
export function agendaRows<Row extends { bucket: string }>(rows: Row[], size: number): Row[] {
  const overdue = rows.filter((row) => row.bucket === "overdue");
  const week = rows.filter((row) => row.bucket === "week");
  const weekShown = week.slice(0, Math.max(Math.min(week.length, 2), size - overdue.length));
  return [...overdue.slice(0, size - weekShown.length), ...weekShown];
}
