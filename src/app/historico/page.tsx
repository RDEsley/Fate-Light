import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountShell } from "@/app/_components/account-shell";
import { SearchTruncatedNote } from "@/app/_components/search-truncated-note";
import { SettingsTabs } from "@/app/_components/settings-tabs";
import { ClientCombobox } from "@/components/ui/form-controls";
import { ListPagination } from "@/components/ui/list-pagination";
import { Icon, type IconName } from "@/components/ui/icon";
import { SearchClearField } from "@/components/ui/search-clear-field";
import { SelectField } from "@/components/ui/select-field";
import { formatDateTimePtBr } from "@/features/mvp/format";
import {
  appendIdInFilter,
  isPageBeyondEnd,
  textSearchParts,
  uuidParameter,
} from "@/features/search/list-query";
import { preloadAttentionItems } from "@/features/alerts/attention";
import { findRelatedRecords } from "@/features/search/related-records";
import { defaultPageSize, parsePage, parsePageSize } from "@/features/search/pagination";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

export const metadata: Metadata = { title: "Histórico" };

const entityOptions = [
  ["all", "Tudo"],
  ["client", "Clientes"],
  ["client_service", "Serviços aplicados"],
  ["charge", "Cobranças"],
  ["expense", "Despesas"],
  ["domain", "Domínios"],
] as const;

const entityDescriptions: Record<string, string> = {
  all: "Todos os registros do workspace",
  charge: "Emissão, pagamento e cancelamento",
  client: "Cadastro e situação comercial",
  client_service: "Aplicação, pausa e encerramento",
  domain: "Acompanhamento e expiração",
  expense: "Lançamento e quitação",
};

const entityMeta: Record<string, { icon: IconName; label: string }> = {
  charge: { icon: "receipt", label: "Cobrança" },
  client: { icon: "user", label: "Cliente" },
  client_service: { icon: "briefcase", label: "Serviço" },
  domain: { icon: "globe", label: "Domínio" },
  expense: { icon: "wallet", label: "Despesa" },
};

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    clientId?: string;
    page?: string;
    per?: string;
    q?: string;
    type?: string;
  }>;
}) {
  const [parameters, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  preloadAttentionItems(context);
  const query = parameters.q?.trim().slice(0, 80) ?? "";
  const entityType = entityOptions.some(([value]) => value === parameters.type)
    ? parameters.type!
    : "all";
  const filteredClientId = uuidParameter(parameters.clientId);
  const page = parsePage(parameters.page);
  const pageSize = parsePageSize(parameters.per);
  const firstRow = (page - 1) * pageSize;

  // Clientes citados pela busca, arquivados inclusive: o histórico de quem saiu da operação
  // continua existindo e precisa ser encontrado pelo nome.
  const relatedRequest = findRelatedRecords(context.supabase, context.workspaceId, query);
  // Lista de apoio inteira: o PostgREST corta cada pedido em 1.000.
  const { data: clients } = await fetchAllRows((from, to) =>
    context.supabase
      .from("clients")
      .select("id, name, trade_name, email, commercial_status")
      .eq("workspace_id", context.workspaceId)
      .is("archived_at", null)
      .order("name")
      .order("id")
      .range(from, to),
  );

  let eventsRequest = context.supabase
    .from("activity_events")
    .select("id, client_id, entity_type, action, summary, occurred_at, clients(name)", {
      count: "exact",
    })
    .eq("workspace_id", context.workspaceId)
    .order("occurred_at", { ascending: false })
    .range(firstRow, firstRow + pageSize - 1);
  const related = await relatedRequest;
  if (query) {
    const parts = textSearchParts(["summary", "action"], query);
    appendIdInFilter(parts, "client_id", related.clientIds);
    eventsRequest = eventsRequest.or(parts.join(","));
  }
  if (entityType !== "all") eventsRequest = eventsRequest.eq("entity_type", entityType);
  if (filteredClientId) eventsRequest = eventsRequest.eq("client_id", filteredClientId);

  const { data: events, error, count } = await eventsRequest;
  const historyHref = (targetPage: number, targetSize = pageSize) => {
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    if (entityType !== "all") next.set("type", entityType);
    if (filteredClientId) next.set("clientId", filteredClientId);
    if (targetSize !== defaultPageSize) next.set("per", String(targetSize));
    if (targetPage > 1) next.set("page", String(targetPage));
    const suffix = next.toString();
    return `/historico${suffix ? `?${suffix}` : ""}` as never;
  };

  if (page > 1 && isPageBeyondEnd(error)) redirect(historyHref(1));

  return (
    <AccountShell
      description="Acompanhe decisões, pagamentos e mudanças sem perder o contexto de cada cliente."
      title="Histórico"
    >
      <div className="settings-layout">
        <aside className="settings-layout__nav">
          <SettingsTabs />
        </aside>
        <div className="settings-layout__content">
          <form className="panel-card history-filters mb-5" method="get">
            {pageSize !== defaultPageSize ? (
              <input name="per" type="hidden" value={pageSize} />
            ) : null}
            <label className="field">
              <span className="field__label">Buscar no histórico</span>
              <span className="relative block">
                <Icon
                  className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  name="search"
                />
                <SearchClearField
                  aria-label="Buscar no histórico"
                  className="w-full pl-9!"
                  defaultValue={query}
                  placeholder="Resumo, cliente, ação..."
                />
              </span>
            </label>
            <SelectField
              defaultValue={entityType}
              label="Tipo de atividade"
              name="type"
              options={entityOptions.map(([value, label]) => ({
                description: entityDescriptions[value],
                label,
                value,
              }))}
            />
            <ClientCombobox
              clients={(clients ?? []).map((client) => ({
                email: client.email,
                id: client.id,
                name: client.name,
                status: client.commercial_status,
                tradeName: client.trade_name,
              }))}
              defaultFilter="all"
              defaultValue={filteredClientId ?? undefined}
              label="Cliente"
              optional
            />
            <button className="button button--primary" type="submit">
              Filtrar
            </button>
          </form>
          {related.truncated || related.failed ? (
            <SearchTruncatedNote failed={related.failed} query={query} />
          ) : null}

          {error ? (
            <p className="panel-card" role="alert">
              Não foi possível carregar o histórico.
            </p>
          ) : events?.length ? (
            <ol className="activity-timeline">
              {events.map((event) => {
                const meta = entityMeta[event.entity_type] ?? {
                  icon: "history" as const,
                  label: "Atividade",
                };
                return (
                  <li key={event.id}>
                    <span className="activity-timeline__icon">
                      <Icon className="size-4" name={meta.icon} />
                    </span>
                    <article className="cartoon-card">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="activity-timeline__type">{meta.label}</span>
                          <h2>{event.summary}</h2>
                        </div>
                        <time dateTime={event.occurred_at}>
                          {formatDateTimePtBr(event.occurred_at, context.workspaceTimezone)}
                        </time>
                      </div>
                      {event.clients?.name && event.client_id ? (
                        <Link
                          className="text-brand-strong mt-2 inline-flex items-center gap-1 text-sm font-semibold hover:underline"
                          href={`/clientes/${event.client_id}`}
                        >
                          <Icon className="size-3.5" name="user" /> {event.clients.name}
                        </Link>
                      ) : null}
                    </article>
                  </li>
                );
              })}
            </ol>
          ) : (
            <section className="panel-card py-10 text-center">
              <Icon className="text-brand mx-auto size-7" name="history" />
              <h2 className="mt-3 text-lg font-black">Nenhuma atividade encontrada</h2>
              <p className="text-muted mt-1 text-sm">
                Ajuste os filtros ou comece a operar o sistema.
              </p>
            </section>
          )}
          <ListPagination
            hrefFor={historyHref}
            label="Paginação do histórico"
            page={page}
            size={pageSize}
            total={count ?? 0}
          />
        </div>
      </div>
    </AccountShell>
  );
}
