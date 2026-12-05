import type { SupabaseClient } from "@supabase/supabase-js";

import { escapeIlikePattern, foldSearchText } from "@/features/search/list-query";
import type { Database } from "@/types/database.generated";

/** O que o cadastro novo traz e pode coincidir com um registro que já existe. */
export type DuplicateProbe = {
  email?: string | null;
  names: string[];
  phone?: string | null;
  taxId?: string | null;
  website?: string | null;
};

/** Registro parecido já cadastrado, com o motivo em linguagem de tela. */
export type DuplicateMatch = {
  clientId: string;
  label: string;
  reasons: string[];
};

type ExistingRecord = {
  clientId: string;
  email: string | null;
  label: string;
  names: (string | null)[];
  phone: string | null;
  taxId: string | null;
  website: string | null;
};

const fold = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();
const digits = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "");
const host = (value: string | null | undefined) =>
  (value ?? "")
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0] ?? "";

/** Telefone com DDD: compara os 10 ou 11 últimos dígitos, ignorando o +55. */
function samePhone(left: string | null | undefined, right: string | null | undefined) {
  const a = digits(left).slice(-10);
  const b = digits(right).slice(-10);
  return a.length >= 8 && a === b;
}

/**
 * Compara o cadastro novo com o que já existe e diz por que cada registro parece o mesmo.
 * Acentos, maiúsculas, pontuação de documento e telefone e o `www.` do site não contam.
 */
export function describeDuplicates(probe: DuplicateProbe, existing: ExistingRecord[]) {
  const names = new Set(probe.names.map(fold).filter((name) => name.length >= 2));
  const byClient = new Map<string, DuplicateMatch>();
  for (const record of existing) {
    const reasons: string[] = [];
    if (record.names.some((name) => name && names.has(fold(name)))) reasons.push("mesmo nome");
    if (probe.email && record.email && fold(probe.email) === fold(record.email))
      reasons.push("mesmo e-mail");
    if (samePhone(probe.phone, record.phone)) reasons.push("mesmo telefone");
    if (probe.website && record.website && host(probe.website) === host(record.website))
      reasons.push("mesmo site");
    if (digits(probe.taxId).length >= 11 && digits(probe.taxId) === digits(record.taxId))
      reasons.push("mesmo CPF/CNPJ");
    if (!reasons.length) continue;
    const current = byClient.get(record.clientId);
    if (current) {
      current.reasons = [...new Set([...current.reasons, ...reasons])];
    } else {
      byClient.set(record.clientId, { clientId: record.clientId, label: record.label, reasons });
    }
  }
  return [...byClient.values()].slice(0, 5);
}

function exact(column: string, value: string) {
  return `${column}.ilike."${escapeIlikePattern(value).replace(/[\\"]/g, "\\$&")}"`;
}

/** Filtro do PostgREST que traz os candidatos; a decisão fina fica em `describeDuplicates`. */
function candidateFilter(probe: DuplicateProbe, nameColumns: string[]) {
  const parts = probe.names
    .filter((name) => name.trim().length >= 2)
    .flatMap((name) => nameColumns.map((column) => exact(column, name.trim())));
  if (probe.email) parts.push(exact("email", probe.email));
  if (probe.website) parts.push(`website.ilike."%${escapeIlikePattern(host(probe.website))}%"`);
  const taxDigits = digits(probe.taxId);
  if (taxDigits.length >= 11) parts.push(`tax_id.ilike.%${taxDigits.split("").join("%")}%`);
  // O telefone é gravado como foi digitado: cada dígito vira um trecho do padrão.
  const phoneDigits = digits(probe.phone).slice(-8);
  if (phoneDigits.length === 8) parts.push(`phone.ilike.%${phoneDigits.split("").join("%")}%`);
  return parts.join(",");
}

/**
 * Clientes e empresas/marcas do workspace que parecem ser o mesmo cadastro, inclusive as
 * empresas de outros clientes e os arquivados. É um aviso: quem decide é o usuário. Uma
 * falha na consulta não barra o cadastro, porque o aviso é ajuda, não regra.
 */
export async function findPossibleDuplicates(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  probe: DuplicateProbe,
  ignoreClientId?: string,
): Promise<DuplicateMatch[]> {
  const clientFilter = candidateFilter(probe, ["name", "trade_name"]);
  const entityFilter = candidateFilter(probe, ["display_name", "legal_name"]);
  if (!clientFilter) return [];
  // Nome com outra acentuação ("Sergio" e "Sérgio") só aparece pela coluna `search_text`.
  // A consulta é separada: sem ela, o aviso ainda funciona pelo nome exato e pelos contatos.
  const foldedFilter = probe.names
    .map(foldSearchText)
    .filter((name) => name.length >= 2)
    .map((name) => `search_text.ilike."%${escapeIlikePattern(name).replace(/[\\"]/g, "\\$&")}%"`)
    .join(",");
  const clientColumns = "id, name, trade_name, email, phone, website, tax_id";
  const entityColumns =
    "client_id, display_name, legal_name, email, phone, website, tax_id, clients(name)";
  const none = { data: [], error: null };
  const [clients, entities, foldedClients, foldedEntities] = await Promise.all([
    supabase
      .from("clients")
      .select(clientColumns)
      .eq("workspace_id", workspaceId)
      .or(clientFilter)
      .limit(20),
    supabase
      .from("client_entities")
      .select(entityColumns)
      .eq("workspace_id", workspaceId)
      .or(entityFilter)
      .limit(20),
    foldedFilter
      ? supabase
          .from("clients")
          .select(clientColumns)
          .eq("workspace_id", workspaceId)
          .or(foldedFilter)
          .limit(20)
      : none,
    foldedFilter
      ? supabase
          .from("client_entities")
          .select(entityColumns)
          .eq("workspace_id", workspaceId)
          .or(foldedFilter)
          .limit(20)
      : none,
  ]);
  const existing: ExistingRecord[] = [
    ...[...(clients.data ?? []), ...(foldedClients.data ?? [])].map((client) => ({
      clientId: client.id,
      email: client.email,
      label: client.name,
      names: [client.name, client.trade_name],
      phone: client.phone,
      taxId: client.tax_id,
      website: client.website,
    })),
    ...[...(entities.data ?? []), ...(foldedEntities.data ?? [])].map((entity) => ({
      clientId: entity.client_id,
      email: entity.email,
      label: `${entity.display_name} (empresa de ${entity.clients?.name ?? "outro cliente"})`,
      names: [entity.display_name, entity.legal_name],
      phone: entity.phone,
      taxId: entity.tax_id,
      website: entity.website,
    })),
  ].filter((record) => record.clientId !== ignoreClientId);
  return describeDuplicates(probe, existing);
}

/** Texto do aviso que acompanha a lista de possíveis duplicados. */
export function duplicateMessage(matches: DuplicateMatch[]) {
  return matches.length === 1
    ? "Já existe um cadastro parecido. Confira antes de criar outro."
    : `Já existem ${matches.length} cadastros parecidos. Confira antes de criar outro.`;
}
