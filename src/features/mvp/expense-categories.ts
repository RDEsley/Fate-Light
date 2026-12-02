/** Categorias de despesa: valores do banco (`expenses_category_check`) e rótulos da interface. */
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

export const expenseCategoryOptions = expenseCategories.map(([value, label]) => ({ label, value }));
export const expenseCategoryLabels = new Map<string, string>(expenseCategories);
