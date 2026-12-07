/** De quem é o custo (ADR-0036). Só o da empresa entra no resultado gerencial. */
export const expenseScopeValues = ["company", "personal", "third_party"] as const;

export type ExpenseScope = (typeof expenseScopeValues)[number];

export const expenseScopeOptions = [
  { description: "Entra no resultado da empresa", label: "Da empresa", value: "company" },
  { description: "Seu, fora do resultado da empresa", label: "Pessoal", value: "personal" },
  {
    description: "Outra pessoa te reembolsa; não conta no resultado",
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
