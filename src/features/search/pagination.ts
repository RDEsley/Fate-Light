/** Linhas por página oferecidas em todas as listas; a primeira é o padrão. */
export const pageSizes = [15, 50, 100, 200, 500] as const;

export const defaultPageSize = pageSizes[0];

export function parsePageSize(value: string | null | undefined): number {
  return pageSizes.find((size) => String(size) === value) ?? defaultPageSize;
}

export function parsePage(value: string | null | undefined) {
  return Math.max(1, Number.parseInt(value ?? "1", 10) || 1);
}

/** Teto de linhas por resposta do PostgREST. */
const batchSize = 1000;

type Response<Row> = {
  count?: number | null;
  data: Row[] | null;
  error: { code?: string; message?: string } | null;
};

/** Grupo de uma lista agrupada: devolve o intervalo pedido, na ordem do grupo, com a contagem. */
export type RowRange<Row> = (from: number, to: number) => PromiseLike<Response<Row>>;

async function readRange<Row>(read: RowRange<Row>, from: number, to: number) {
  const rows: Row[] = [];
  for (let start = from; start <= to; start += batchSize) {
    const { data, error } = await read(start, Math.min(to, start + batchSize - 1));
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
  }
  return { data: rows, error: null };
}

/**
 * Uma página de uma lista em dois blocos (o que está em aberto e, depois, o que foi resolvido).
 * O segundo bloco pode vir de várias consultas, intercaladas por `merge`.
 */
export async function pageOfGroups<Row>({
  first,
  merge = (rows) => rows,
  page,
  rest,
  size,
}: {
  first: RowRange<Row>;
  merge?: (rows: Row[]) => Row[];
  page: number;
  rest: RowRange<Row>[];
  size: number;
}) {
  // Contagens primeiro: pedir um intervalo além do fim do bloco é erro no PostgREST.
  const heads = await Promise.all([first, ...rest].map((read) => read(0, 0)));
  const [firstCount = 0, ...restCounts] = heads.map((head) => head.count ?? 0);
  const count = firstCount + restCounts.reduce((total, value) => total + value, 0);
  const headError = heads.find((head) => head.error)?.error ?? null;
  if (headError) return { count, data: [] as Row[], error: headError };

  const start = (page - 1) * size;
  const data: Row[] = [];
  let error: Response<Row>["error"] = null;

  if (start < firstCount) {
    const result = await readRange(first, start, Math.min(firstCount, start + size) - 1);
    data.push(...result.data);
    error = result.error;
  }

  const restStart = Math.max(0, start - firstCount);
  const restEnd = start + size - firstCount;
  if (!error && restEnd > restStart) {
    // Intercaladas, cada consulta precisa entregar desde o início até o fim da página.
    const results = await Promise.all(
      rest.map((read, index) => readRange(read, 0, Math.min(restCounts[index] ?? 0, restEnd) - 1)),
    );
    error = results.find((result) => result.error)?.error ?? null;
    data.push(...merge(results.flatMap((result) => result.data)).slice(restStart, restEnd));
  }

  return { count, data, error };
}
