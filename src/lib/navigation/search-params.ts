/**
 * Acrescenta, troca ou remove parâmetros de um caminho interno ("/cobrancas?state=overdue"),
 * sem duplicar `?` nem `status`. `null` remove o parâmetro.
 */
export function withSearch(path: string, updates: Record<string, string | null>): string {
  const url = new URL(path, "http://local");
  for (const [key, value] of Object.entries(updates)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  const search = url.searchParams.toString();
  return `${url.pathname}${search ? `?${search}` : ""}${url.hash}`;
}

/** Caminho sem a busca, para `revalidatePath` e comparações de tela. */
export function pathOnly(path: string): string {
  return new URL(path, "http://local").pathname;
}
