/**
 * Frequências da despesa fixa que se repete. Só as que andam em meses: o dia da série se mantém
 * depois de um mês curto (ADR-0027), como nas cobranças.
 */
export const expenseRecurrenceValues = [
  "monthly",
  "bimonthly",
  "quarterly",
  "semiannual",
  "annual",
] as const;

export type ExpenseRecurrence = (typeof expenseRecurrenceValues)[number];

const labels: Record<ExpenseRecurrence, { label: string; short: string }> = {
  annual: { label: "Todo ano", short: "Anual" },
  bimonthly: { label: "A cada 2 meses", short: "Bimestral" },
  monthly: { label: "Todo mês", short: "Mensal" },
  quarterly: { label: "A cada 3 meses", short: "Trimestral" },
  semiannual: { label: "A cada 6 meses", short: "Semestral" },
};

export const expenseRecurrenceOptions = expenseRecurrenceValues.map((value) => ({
  label: labels[value].label,
  value,
}));

export function isExpenseRecurrence(value: unknown): value is ExpenseRecurrence {
  return (expenseRecurrenceValues as readonly unknown[]).includes(value);
}

/** "Mensal", "Anual"…; `null` quando a despesa não faz parte de uma série. */
export function expenseRecurrenceShortLabel(
  recurrenceGroupId: string | null | undefined,
  frequency: string | null | undefined,
) {
  return recurrenceGroupId && isExpenseRecurrence(frequency) ? labels[frequency].short : null;
}
