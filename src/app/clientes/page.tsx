import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountShell } from "@/app/_components/account-shell";
import { SearchTruncatedNote } from "@/app/_components/search-truncated-note";
import { ListPagination } from "@/components/ui/list-pagination";
import { Icon } from "@/components/ui/icon";
import { SearchClearField } from "@/components/ui/search-clear-field";
import { partnershipFrom } from "@/features/clients/partnership";
import { clientListHref, parseClientQuery } from "@/features/clients/query";
import { readClientLinks } from "@/features/clients/schemas";
import {
  appendIdInFilter,
  idsMatchingText,
  isPageBeyondEnd,
  maximumIdsInFilter,
  digitSearchParts,
  foldedSearchPattern,
  textSearchParts,
} from "@/features/search/list-query";
import { preloadAttentionItems } from "@/features/alerts/attention";
import { defaultPageSize } from "@/features/search/pagination";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { ClientStatusMessage } from "./status-message";
import { ClientSummaryCard } from "./client-summary-card";

export const metadata: Metadata = { title: "Clientes" };

const stateFilters = [
  ["all", "Todos"],
  ["active", "Ativos"],
  ["budget", "Orçamento"],
  ["pending", "Pendentes"],
  ["inactive", "Inativos"],
  ["blacklist", "Lista negra"],
  ["archived", "Arquivados"],
] as const;

type ClientsPageProps = {
  searchParams: Promise<{
    page?: string;
    q?: string;
    state?: string;
    status?: string;
    view?: string;
  }>;
};

export default async function ClientsPage({ searchParams }: ClientsPageProps) {
  const parameters = await searchParams;
  const query = parseClientQuery(parameters);
  const context = await requireWorkspaceContext();
  preloadAttentionItems(context);
  const { supabase, workspaceId, workspaceTimezone } = context;
  const pageSize = query.per;
  const firstRow = (query.page - 1) * pageSize;
  const showingArchived = query.state === "archived";
  const showingEntities = query.view === "entities";
  const showingOverdue = query.view === "overdue";
  // A ordenação combina situação e dinheiro: ativos primeiro, e dentro de cada situação
  // quem mais rendeu na frente, com o cliente mais antigo desempatando. Ordenar e paginar
  // sobre a view garante que isso valha para a lista inteira, não só para a página aberta.
  // Em "Em atraso" a pergunta é outra — de quem cobrar primeiro —, então o valor vencido manda.
  let request = supabase
    .from("client_directory")
    .select("*", { count: "exact" })
    .eq("workspace_id", workspaceId);
  if (showingOverdue) {
    request = request.gt("overdue_charges", 0).order("overdue_amount", { ascending: false });
  }
  request = request
    .order("status_rank")
    .order("lifetime_revenue", { ascending: false })
    .order("first_service_start", { nullsFirst: false })
    .order("name")
    .order("id")
    .range(firstRow, firstRow + pageSize - 1);
  request = showingArchived
    ? request.not("archived_at", "is", null)
    : request.is("archived_at", null);
  if (query.state !== "all" && !showingArchived) {
    request = request.eq("commercial_status", query.state);
  }
  let relatedFailed = false;
  let relatedTruncated = false;
  if (query.q) {
    // A view só tem as colunas do próprio cliente. Empresa/marca (nome e razão social),
    // descrição e links ficam em outro lugar: sem isto, buscar a marca do cliente dava zero.
    // Nome sem acento ("sergio" acha "Sérgio") vem das colunas `search_text`, em consultas à
    // parte para que uma falha nelas não derrube a busca pelo texto exato.
    const [entities, described, linked, foldedClients, foldedEntities] = await Promise.all([
      supabase
        .from("client_entities")
        .select("client_id")
        .eq("workspace_id", workspaceId)
        .or(
          [
            ...textSearchParts(["display_name", "legal_name", "tax_id"], query.q),
            ...digitSearchParts(["tax_id", "phone"], query.q),
          ].join(","),
        )
        .limit(maximumIdsInFilter + 1),
      supabase
        .from("clients")
        .select("id")
        .eq("workspace_id", workspaceId)
        .or(
          [
            ...textSearchParts(["details", "tax_id", "responsible_name"], query.q),
            ...digitSearchParts(["tax_id"], query.q),
          ].join(","),
        )
        .limit(maximumIdsInFilter + 1),
      // Links são JSON: o filtro textual do PostgREST não alcança dentro deles. Só os clientes
      // com algum link vêm, todos (em páginas), e o texto é conferido aqui.
      fetchAllRows((from, to) =>
        supabase
          .from("clients")
          .select("id, links")
          .eq("workspace_id", workspaceId)
          .neq("links", "[]")
          .order("id")
          .range(from, to),
      ),
      supabase
        .from("clients")
        .select("id")
        .eq("workspace_id", workspaceId)
        .ilike("search_text", foldedSearchPattern(query.q))
        .limit(maximumIdsInFilter + 1),
      supabase
        .from("client_entities")
        .select("client_id")
        .eq("workspace_id", workspaceId)
        .ilike("search_text", foldedSearchPattern(query.q))
        .limit(maximumIdsInFilter + 1),
    ]);
    // Consulta auxiliar que falha ou passa do teto deixa a lista incompleta: a tela avisa.
    relatedFailed = Boolean(
      entities.error ||
      described.error ||
      linked.error ||
      foldedClients.error ||
      foldedEntities.error,
    );
    relatedTruncated = [entities, described, foldedClients, foldedEntities].some(
      (result) => (result.data?.length ?? 0) > maximumIdsInFilter,
    );
    const linkMatches = (linked.data ?? [])
      .filter(
        (row) => idsMatchingText(readClientLinks(row.links), query.q, ["label", "url"]).length,
      )
      .map((row) => row.id);
    const relatedIds = [
      ...new Set([
        ...(entities.data ?? []).map((row) => row.client_id),
        ...(described.data ?? []).map((row) => row.id),
        ...(foldedClients.data ?? []).map((row) => row.id),
        ...(foldedEntities.data ?? []).map((row) => row.client_id),
        ...linkMatches,
      ]),
    ];
    const parts = [
      ...textSearchParts(["name", "trade_name", "email", "phone", "notes"], query.q),
      ...digitSearchParts(["phone"], query.q),
    ];
    relatedTruncated = appendIdInFilter(parts, "id", relatedIds) || relatedTruncated;
    request = request.or(parts.join(","));
  }
  // A contagem de empresas/marcas vem agregada da view: filtrar por uma lista de ids na URL
  // estourava o tamanho do pedido em contas grandes.
  if (showingEntities) request = request.gt("active_entities", 0);
  const { data: clients, error, count } = await request;
  if (query.page > 1 && isPageBeyondEnd(error)) redirect(clientListHref(query, 1));
  const total = count ?? 0;
  // A view do diretório não traz a pessoa de contato: ela vem da tabela, só para a página.
  const listedIds = (clients ?? []).flatMap((client) => (client.id ? [client.id] : []));
  const { data: contactRows } = listedIds.length
    ? await context.supabase
        .from("clients")
        .select("id, responsible_name")
        .eq("workspace_id", context.workspaceId)
        .in("id", listedIds)
    : { data: [] };
  const responsibleById = new Map(
    (contactRows ?? []).map((row) => [row.id, row.responsible_name?.trim() || null]),
  );

  return (
    <AccountShell
      description="Encontre, cadastre e mantenha os clientes usados na operação diária."
      title="Clientes"
    >
      <ClientStatusMessage status={parameters.status} />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted flex items-center gap-2 text-sm">
          <span className="bg-brand-soft text-brand-strong grid size-8 place-items-center rounded-lg">
            <Icon className="size-4" name="users" />
          </span>
          <strong className="text-foreground">{total}</strong>{" "}
          {total === 1 ? "cliente" : "clientes"}
        </p>
        <Link
          className="bg-brand text-brand-contrast border-brand-strong flex min-h-11 items-center gap-2 rounded-xl border-2 px-5 py-2.5 font-black shadow-[2px_2px_0_rgba(37,50,58,.14)]"
          href="/clientes/novo"
        >
          <Icon className="size-4" name="plus" /> Novo cliente
        </Link>
      </div>
      <form className="panel-card mb-5 grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3!" method="get">
        {query.per !== defaultPageSize ? (
          <input name="per" type="hidden" value={query.per} />
        ) : null}
        <label className="relative text-sm font-semibold">
          <span className="sr-only">Buscar por nome</span>
          <Icon
            className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            name="search"
          />
          <SearchClearField
            aria-label="Buscar cliente"
            className="min-h-11 w-full rounded-xl pr-4 pl-9"
            defaultValue={query.q}
            placeholder="Nome, empresa, e-mail, telefone..."
          />
        </label>
        <button className="button button--primary" type="submit">
          Filtrar
        </button>
        {query.view !== "all" ? <input name="view" type="hidden" value={query.view} /> : null}
        <div className="client-filter-pills col-span-2">
          {stateFilters.map(([value, label]) => (
            <Link
              aria-current={query.state === value ? "page" : undefined}
              href={filterHref(query.q, value, query.view)}
              key={value}
            >
              {label}
            </Link>
          ))}
          <Link
            aria-current={showingEntities ? "page" : undefined}
            href={filterHref(query.q, query.state, showingEntities ? "all" : "entities")}
          >
            Com empresas/marcas
          </Link>
          <Link
            aria-current={showingOverdue ? "page" : undefined}
            href={filterHref(query.q, query.state, showingOverdue ? "all" : "overdue")}
          >
            Em atraso
          </Link>
        </div>
      </form>
      {showingEntities ? (
        <aside className="helper-note mb-4" role="status">
          <Icon className="size-4" name="building" />
          <span>
            Mostrando apenas clientes que já têm empresa ou marca cadastrada.{" "}
            <Link href={filterHref(query.q, query.state, "all")}>Ver todos os clientes</Link>
          </span>
        </aside>
      ) : null}
      {showingOverdue ? (
        <aside className="helper-note mb-4" role="status">
          <Icon className="size-4" name="alert" />
          <span>
            Clientes com cobrança vencida, de quem deve mais para quem deve menos.{" "}
            <Link href={filterHref(query.q, query.state, "all")}>Ver todos os clientes</Link>
          </span>
        </aside>
      ) : null}
      {relatedFailed || relatedTruncated ? (
        <SearchTruncatedNote failed={relatedFailed} query={query.q} />
      ) : null}
      {error ? (
        <p className="border-line bg-surface rounded-2xl border p-6" role="alert">
          Não foi possível carregar os clientes.
        </p>
      ) : clients?.length ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 xl:grid-cols-3">
          {clients.map((client) => {
            // Toda coluna de view chega anulável para o gerador de tipos; na prática
            // id e nome vêm de colunas NOT NULL da tabela base.
            const clientId = client.id ?? "";
            const clientName = client.name ?? "";
            return (
              <ClientSummaryCard
                activeServices={client.active_services ?? 0}
                clientId={clientId}
                earned={Number(client.lifetime_revenue ?? 0)}
                email={client.email}
                entityCount={client.active_entities ?? 0}
                expiringDomains={client.expiring_domains ?? 0}
                key={clientId}
                links={client.links}
                name={clientName}
                notes={client.notes}
                overdueAmount={Number(client.overdue_amount ?? 0)}
                overdueCharges={client.overdue_charges ?? 0}
                partnership={partnershipFrom(client.first_paid_at, workspaceTimezone)}
                phone={client.phone}
                responsibleName={responsibleById.get(clientId) ?? null}
                showingArchived={showingArchived}
                status={client.commercial_status ?? "inactive"}
                tradeName={client.trade_name}
                website={client.website}
              />
            );
          })}
        </div>
      ) : (
        <section className="border-line bg-surface rounded-2xl border p-8 text-center">
          <h2 className="text-xl font-semibold">Nenhum cliente encontrado</h2>
          <p className="text-muted mt-2">
            {showingArchived
              ? "Nenhum cliente arquivado por aqui."
              : showingOverdue
                ? "Nenhum cliente com cobrança vencida."
                : "Ajuste a busca ou crie o primeiro cliente."}
          </p>
        </section>
      )}
      <ListPagination
        hrefFor={(page, size) => clientListHref(query, page, size)}
        label="Paginação de clientes"
        page={query.page}
        size={pageSize}
        total={total}
      />
    </AccountShell>
  );
}

/** Monta o link de um filtro preservando busca, situação e o recorte de empresas/marcas. */
function filterHref(search: string, state: string, view: string) {
  const parameters = new URLSearchParams();
  if (search) parameters.set("q", search);
  if (state !== "all") parameters.set("state", state);
  if (view !== "all") parameters.set("view", view);
  const suffix = parameters.toString();
  return (suffix ? `/clientes?${suffix}` : "/clientes") as Route;
}
