import { z } from "zod";

/**
 * Escape de metacaracteres do padrão ILIKE do Postgres/PostgREST.
 */
export function escapeIlikePattern(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/**
 * Condições do `or` do PostgREST, uma por coluna. O valor vai entre aspas porque vírgula,
 * parênteses e ponto são sintaxe do filtro: sem elas, buscar "(61)" ou "Silva, João"
 * derrubava a consulta inteira.
 */
export function textSearchParts(columns: string[], query: string) {
  const pattern = `%${escapeIlikePattern(query)}%`;
  const quoted = `"${pattern.replace(/[\\"]/g, "\\$&")}"`;
  return columns.map((column) => `${column}.ilike.${quoted}`);
}

/**
 * Busca por documento ou telefone ignorando a pontuação. "12.345.678" precisa achar o CNPJ
 * gravado só com dígitos, e "900001234" o telefone gravado como "(37) 90000-1234". Cada dígito
 * vira um trecho do padrão (`%9%9%6%...%`), então separadores entre eles não atrapalham.
 *
 * Só vale para busca feita de dígitos e pontuação, com 6 dígitos ou mais: com menos, ou com
 * letras no meio, o padrão solto acharia número demais por acaso.
 */
export function digitSearchParts(columns: string[], query: string) {
  if (!/^[\d\s().\-/+]+$/.test(query)) return [];
  const digits = query.replace(/\D/g, "");
  if (digits.length < 6) return [];
  const pattern = `%${digits.split("").join("%")}%`;
  return columns.map((column) => `${column}.ilike.${pattern}`);
}

/**
 * Texto em minúsculas e sem acentos, o mesmo que o banco grava em `search_text` (migration
 * 20261205214935). Buscar "sergio" compara "sergio" com "sergio avila", e acha "Sérgio Ávila".
 */
export function foldSearchText(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();
}

/** Padrão do `ilike` sobre `search_text` para o termo digitado, já sem acentos. */
export function foldedSearchPattern(query: string) {
  return `%${escapeIlikePattern(foldSearchText(query))}%`;
}

/** Cláusula `or` do PostgREST para colunas textuais da própria tabela. */
export function textSearchOrFilter(columns: string[], query: string) {
  return textSearchParts(columns, query).join(",");
}

/** Identificador vindo da URL: o que não é UUID não filtra, em vez de virar erro do banco. */
export function uuidParameter(value: unknown) {
  const parsed = z.uuid().safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * O PostgREST responde 416 quando a página pedida passa do fim da lista (link antigo, ou o
 * último registro da página acabou de sair dela). É caso de voltar à primeira, não de erro.
 */
export function isPageBeyondEnd(error: { code?: string } | null) {
  return error?.code === "PGRST103";
}

/**
 * IDs por filtro `in` na URL. Cada UUID ocupa ~37 caracteres: sem teto, uma busca por uma
 * letra numa conta grande gerava um pedido maior do que o gateway aceita.
 */
export const maximumIdsInFilter = 150;

/**
 * Acrescenta `column.in.(id1,id2)` quando há IDs relacionados que batem na busca. Devolve
 * `true` quando a lista passou do teto e só os primeiros entraram, para a tela avisar.
 */
export function appendIdInFilter(parts: string[], column: string, ids: string[]) {
  if (!ids.length) return false;
  parts.push(`${column}.in.(${ids.slice(0, maximumIdsInFilter).join(",")})`);
  return ids.length > maximumIdsInFilter;
}

export function idsMatchingText<T extends Record<string, unknown>>(
  rows: T[] | null | undefined,
  query: string,
  fields: (keyof T)[],
  idField: keyof T = "id" as keyof T,
) {
  const needle = query.trim().toLocaleLowerCase("pt-BR");
  if (!needle) return [] as string[];
  return (rows ?? [])
    .filter((row) =>
      fields.some((field) => {
        const value = row[field];
        return typeof value === "string" && value.toLocaleLowerCase("pt-BR").includes(needle);
      }),
    )
    .map((row) => String(row[idField]));
}

/** Filtros do PostgREST que a lista e os totais dela aplicam igual, seja qual for o `select`. */
export interface FilterableRequest {
  eq(column: string, value: number | string): this;
  gte(column: string, value: string): this;
  lt(column: string, value: string): this;
  lte(column: string, value: string): this;
  neq(column: string, value: number | string): this;
  or(filters: string): this;
}
