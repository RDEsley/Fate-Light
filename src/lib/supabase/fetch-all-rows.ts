/** O PostgREST do projeto devolve no máximo 1.000 linhas por pedido (`max_rows`). */
export const postgrestPageSize = 1000;
/** Teto de segurança: listas de apoio maiores que isso pedem busca no servidor, não carga total. */
const maximumRows = 20_000;

type PageResult<Row> = { data: Row[] | null; error: unknown };

/**
 * Lê uma lista de apoio inteira em páginas de 1.000. Um `.limit(2000)` era cortado em 1.000 em
 * silêncio, e seletores, contagens e validações perdiam registros sem aviso.
 *
 * `page` recebe o intervalo e deve ordenar por uma coluna única no fim (por exemplo `id`),
 * para as páginas não repetirem nem pularem linhas.
 */
export async function fetchAllRows<Row>(
  page: (from: number, to: number) => PromiseLike<PageResult<Row>>,
): Promise<{ data: Row[]; error: unknown }> {
  const rows: Row[] = [];
  for (let from = 0; from < maximumRows; from += postgrestPageSize) {
    const { data, error } = await page(from, from + postgrestPageSize - 1);
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
    if (!data || data.length < postgrestPageSize) break;
  }
  return { data: rows, error: null };
}
