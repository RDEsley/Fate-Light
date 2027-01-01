import { isoDateOfInstant } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";

/**
 * Despesas não mensais diluídas pelos meses que cobrem (ADR-0042). É só um modo de ver o painel:
 * o pagamento, o extrato e o caixa continuam no valor e no dia reais.
 */

export const spreadFrequencies = ["bimonthly", "quarterly", "semiannual", "annual"] as const;

const coveredMonths: Record<(typeof spreadFrequencies)[number], number> = {
  annual: 12,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
};

export type SpreadExpense = {
  amount: number | string;
  company_paid_amount: number | string | null;
  due_date: string;
  paid_at: string | null;
  paid_by_company: boolean;
  recurrence_frequency: string | null;
};

export type SpreadEntry = { cents: number; date: string };

/** Partes iguais em centavos; a sobra da divisão vai para as primeiras, e a soma fecha exata. */
export function splitCents(cents: number, parts: number) {
  const base = Math.floor(cents / parts);
  const remainder = cents - base * parts;
  return Array.from({ length: parts }, (_, index) => base + (index < remainder ? 1 : 0));
}

function firstOfMonth(date: string, offset: number) {
  const [year = 0, month = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10);
}

/**
 * Para cada despesa paga que cobre vários meses, tira o pagamento do dia em que saiu e põe uma
 * parte no dia 1 de cada mês coberto, a partir do mês do vencimento.
 */
export function spreadEntries(expenses: SpreadExpense[], timeZone: string): SpreadEntry[] {
  return expenses.flatMap((expense) => {
    const frequency = spreadFrequencies.find((value) => value === expense.recurrence_frequency);
    if (!frequency || !expense.paid_at) return [];
    // A mesma regra do banco (ADR-0041): a parte dividida, senão o valor pela marca.
    const cents =
      persistedToCents(
        expense.company_paid_amount ?? (expense.paid_by_company ? expense.amount : 0),
      ) ?? 0;
    if (!cents) return [];
    return [
      { cents: -cents, date: isoDateOfInstant(expense.paid_at, timeZone) },
      ...splitCents(cents, coveredMonths[frequency]).map((share, index) => ({
        cents: share,
        date: firstOfMonth(expense.due_date, index),
      })),
    ];
  });
}

/** Quanto somar às despesas pagas do período para vê-las diluídas; pode ser negativo. */
export function spreadAdjustment(entries: SpreadEntry[], start: string, end: string) {
  return entries
    .filter((entry) => entry.date >= start && entry.date <= end)
    .reduce((total, entry) => total + entry.cents, 0);
}
