/** Categorias padrão de despesa: códigos do banco (`expenses_category_check`) e rótulos. */
export const expenseCategories = [
  ["tools", "Ferramentas"],
  ["artificial_intelligence", "Inteligência artificial"],
  ["agents", "Agentes"],
  ["staff_contractors", "Funcionários ou prestadores"],
  ["domains", "Domínios"],
  ["hosting", "Hospedagem"],
  ["software", "Software"],
  ["marketing", "Marketing"],
  ["other", "Outros"],
] as const;

export const expenseCategoryLabels = new Map<string, string>(expenseCategories);

/** Opção do campo de categoria; `id` marca a criada pelo usuário, que pode sair da lista. */
export type ExpenseCategoryOption = { id?: string; label: string; value: string };

export const expenseCategoryOptions: ExpenseCategoryOption[] = expenseCategories.map(
  ([value, label]) => ({ label, value }),
);

export const expenseCategoryNameMax = 60;

function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR");
}

/** Rótulo de exibição: o da categoria padrão ou o próprio nome criado pelo usuário (ADR-0034). */
export function expenseCategoryLabel(category: string) {
  return expenseCategoryLabels.get(category) ?? category;
}

export function isDefaultExpenseCategory(category: string) {
  return expenseCategoryLabels.has(category);
}

/**
 * Converte o que foi digitado no valor guardado. Quem digita "hospedagem" ou "Domínios" cai na
 * categoria padrão, sem criar uma cópia; o resto vira nome próprio com a primeira letra
 * maiúscula e espaços normalizados.
 */
export function normalizeExpenseCategory(input: string) {
  const text = input.replace(/\s+/g, " ").trim();
  if (!text) return "";
  if (expenseCategoryLabels.has(text)) return text;
  const folded = fold(text);
  const builtIn = expenseCategories.find(([, label]) => fold(label) === folded);
  if (builtIn) return builtIn[0];
  return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
}

/**
 * Padrões primeiro, depois as criadas pelo usuário em ordem alfabética, e "Outros" por último:
 * é a saída de quem não achou nada melhor.
 */
export function buildExpenseCategoryOptions(custom: { id: string; name: string }[] = []) {
  const defaults = expenseCategoryOptions.filter((option) => option.value !== "other");
  const own = [...custom]
    .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"))
    .map((category) => ({ id: category.id, label: category.name, value: category.name }));
  return [...defaults, ...own, { label: "Outros", value: "other" }];
}

export { fold as foldExpenseCategory };
