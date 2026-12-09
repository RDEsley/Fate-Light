/**
 * De quem é o custo (ADR-0036). Informativo: o que entra no resultado é se o dinheiro saiu da
 * conta da empresa (ADR-0037), não a natureza.
 */
export const expenseScopeValues = ["company", "personal", "third_party"] as const;

export type ExpenseScope = (typeof expenseScopeValues)[number];

export const expenseScopeOptions = [
  { description: "Custo do negócio", label: "Da empresa", value: "company" },
  { description: "Gasto seu, pago pela empresa ou por fora", label: "Pessoal", value: "personal" },
  {
    description: "De outra pessoa, que te reembolsa",
    label: "Repasse de terceiro",
    value: "third_party",
  },
] satisfies { description: string; label: string; value: ExpenseScope }[];

export function parseExpenseScope(value: string | null | undefined): ExpenseScope | "all" {
  return expenseScopeValues.find((scope) => scope === value) ?? "all";
}

/** Rótulo curto para a lista e o CSV; no repasse, com o nome de quem reembolsa. */
export function expenseScopeLabel(scope: string, reimbursedBy?: string | null) {
  if (scope === "personal") return "Pessoal";
  if (scope === "third_party") return reimbursedBy ? `Repasse de ${reimbursedBy}` : "Repasse";
  return "Da empresa";
}
