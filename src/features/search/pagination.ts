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

/** Bloco de uma lista: uma consulta ou várias, intercaladas por `merge`. */
export type RowSection<Row> = { merge?: (rows: Row[]) => Row[]; reads: RowRange<Row>[] };

/**
 * Uma página de uma lista em blocos seguidos (em aberto, cortesias, resolvidas). `counts` traz o
 * total de cada bloco no filtro inteiro, que é o número do cabeçalho: contar só as linhas da
 * página dizia "Pagas 10" quando havia 84.
 */
export async function pageOfSections<Row>({
  page,
  sections,
  size,
}: {
  page: number;
  sections: RowSection<Row>[];
  size: number;
}) {
  // Contagens primeiro: pedir um intervalo além do fim do bloco é erro no PostgREST.
  const heads = await Promise.all(
    sections.map((section) => Promise.all(section.reads.map((read) => read(0, 0)))),
  );
  const readCounts = heads.map((section) => section.map((head) => head.count ?? 0));
  const counts = readCounts.map((section) => section.reduce((total, value) => total + value, 0));
  const count = counts.reduce((total, value) => total + value, 0);
  const headError = heads.flat().find((head) => head.error)?.error ?? null;
  if (headError) return { count, counts, data: [] as Row[], error: headError };

  const start = (page - 1) * size;
  const data: Row[] = [];
  let offset = 0;
  for (const [index, { merge = (rows: Row[]) => rows, reads }] of sections.entries()) {
    const length = counts[index] ?? 0;
    const from = Math.max(0, start - offset);
    const to = Math.min(length, start + size - offset);
    offset += length;
    if (to <= from) continue;
    // Intercaladas, cada consulta precisa entregar desde o início até o fim da página.
    const single = reads.length === 1;
    const results = await Promise.all(
      reads.map((read, position) =>
        readRange(read, single ? from : 0, Math.min(readCounts[index]?.[position] ?? 0, to) - 1),
      ),
    );
    const error = results.find((result) => result.error)?.error ?? null;
    if (error) return { count, counts, data, error };
    const rows = merge(results.flatMap((result) => result.data));
    data.push(...(single ? rows : rows.slice(from, to)));
  }

  return { count, counts, data, error: null };
}

/** Lista em dois blocos: o que está em aberto e, depois, o que foi resolvido. */
export function pageOfGroups<Row>({
  first,
  merge,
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
  return pageOfSections({ page, sections: [{ reads: [first] }, { merge, reads: rest }], size });
}
