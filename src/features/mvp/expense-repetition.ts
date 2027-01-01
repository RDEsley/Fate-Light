import { expenseRecurrenceValues, type ExpenseRecurrence } from "./expense-recurrence";
import { addDays, daysBetween } from "./format";
import { persistedToCents } from "./money";
import { addBillingPeriod } from "./recurrence";

/**
 * Despesas avulsas que na prática se repetem ("Recarga celular" todo mês). Fora de uma série elas
 * não entram na previsão de caixa. Aqui só se detecta e sugere: quem transforma é o usuário.
 */

export type RepeatableExpense = {
  amount: number | string;
  client_id: string | null;
  description: string;
  due_date: string;
  id: string;
  recurrence_active: boolean;
  recurrence_group_id: string | null;
  status: string;
};

export type RepetitionSuggestion = {
  /** A ocorrência mais recente, de onde saem valor, categoria e cliente da nova despesa. */
  description: string;
  expenseId: string;
  frequency: ExpenseRecurrence;
  nextDate: string;
  occurrences: number;
  /** Já há uma a pagar: ligar a repetição nela, sem criar outra. */
  pendingId: string | null;
  signature: string;
};

/** Distância típica entre duas ocorrências, com a folga de quem paga uns dias antes ou depois. */
const windows: Record<ExpenseRecurrence, [number, number]> = {
  annual: [350, 380],
  bimonthly: [54, 68],
  monthly: [25, 36],
  quarterly: [82, 100],
  semiannual: [170, 195],
};

const minimumOccurrences = 3;
/** Variação aceita em torno do valor mediano: recarga e conta de consumo oscilam um pouco. */
const amountTolerance = 0.25;

const monthNames =
  /\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b/g;

/** "Recarga celular 03/2027" e "recarga Celular - abril" são a mesma despesa. */
export function normalizeDescription(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(monthNames, " ")
    .replace(/[\d/.\-–—_#()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function repetitionSignature(expense: { client_id: string | null; description: string }) {
  return `${expense.client_id ?? "geral"}:${normalizeDescription(expense.description)}`;
}

function median(values: number[]) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

export function suggestRepetitions(
  expenses: RepeatableExpense[],
  dismissed: ReadonlySet<string>,
  today: string,
): RepetitionSuggestion[] {
  const groups = new Map<string, RepeatableExpense[]>();
  const running = new Set<string>();
  for (const expense of expenses) {
    const signature = repetitionSignature(expense);
    if (expense.recurrence_active) running.add(signature);
    // Ocorrência de uma série, ativa ou encerrada, já foi decidida pelo usuário.
    if (expense.recurrence_group_id) continue;
    const group = groups.get(signature);
    if (group) group.push(expense);
    else groups.set(signature, [expense]);
  }

  return [...groups].flatMap(([signature, rows]) => {
    if (running.has(signature) || dismissed.has(signature)) return [];
    if (signature.endsWith(":") || rows.length < minimumOccurrences) return [];
    const sorted = [...rows].sort((left, right) => (left.due_date < right.due_date ? -1 : 1));
    const gaps = sorted
      .slice(1)
      .map((row, index) => daysBetween(sorted[index]!.due_date, row.due_date));
    const frequency = expenseRecurrenceValues.find((value) =>
      gaps.every((gap) => gap >= windows[value][0] && gap <= windows[value][1]),
    );
    if (!frequency) return [];
    const cents = sorted.map((row) => persistedToCents(row.amount) ?? 0);
    const middle = median(cents);
    if (cents.some((value) => Math.abs(value - middle) > middle * amountTolerance)) return [];

    const latest = sorted[sorted.length - 1]!;
    const nextDate = addBillingPeriod(latest.due_date, frequency);
    // Parou de acontecer: passou mais de meio período da data esperada.
    if (addDays(nextDate, Math.round(windows[frequency][0] / 2)) < today) return [];
    return [
      {
        description: latest.description,
        expenseId: latest.id,
        frequency,
        nextDate,
        occurrences: sorted.length,
        pendingId: sorted.find((row) => row.status === "pending")?.id ?? null,
        signature,
      },
    ];
  });
}
