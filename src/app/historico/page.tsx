import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountShell } from "@/app/_components/account-shell";
import { SearchTruncatedNote } from "@/app/_components/search-truncated-note";
import { SettingsTabs } from "@/app/_components/settings-tabs";
import { ClientCombobox } from "@/components/ui/form-controls";
import { ListPagination } from "@/components/ui/list-pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon, type IconName } from "@/components/ui/icon";
import { SearchClearField } from "@/components/ui/search-clear-field";
import { activityHref, activityTone, groupActivityByDay } from "@/features/mvp/activity";
import { dayLabel, isoDateInTimeZone } from "@/features/mvp/format";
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
  ["product", "Produtos próprios"],
  ["charge", "Cobranças"],
  ["expense", "Despesas"],
  ["domain", "Domínios"],
] as const;

const entityMeta: Record<string, { icon: IconName; label: string }> = {
  charge: { icon: "receipt", label: "Cobrança" },
  client: { icon: "user", label: "Cliente" },
  client_service: { icon: "briefcase", label: "Serviço" },
  product: { icon: "trend-up", label: "Produto próprio" },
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
    .select("id, client_id, entity_id, entity_type, action, summary, occurred_at, clients(name)", {
      count: "exact",
    })
    .eq("workspace_id", context.workspaceId)
    .order("occurred_at", { ascending: false })
    .order("id")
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
  const historyHref = (targetPage: number, targetSize = pageSize, type = entityType) => {
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    if (type !== "all") next.set("type", type);
    if (filteredClientId) next.set("clientId", filteredClientId);
    if (targetSize !== defaultPageSize) next.set("per", String(targetSize));
    if (targetPage > 1) next.set("page", String(targetPage));
    const suffix = next.toString();
    return `/historico${suffix ? `?${suffix}` : ""}` as never;
  };

  if (page > 1 && isPageBeyondEnd(error)) redirect(historyHref(1));

  // Só vira link o registro que ainda existe: o histórico também guarda o que foi excluído.
  const idsOf = (type: string) =>
    (events ?? []).filter((event) => event.entity_type === type).map((event) => event.entity_id);
  const existing = new Set(
    (
      await Promise.all(
        (
          [
            ["charges", idsOf("charge")],
            ["client_services", idsOf("client_service")],
            ["own_products", idsOf("product")],
            ["domains", idsOf("domain")],
            ["expenses", idsOf("expense")],
          ] as const
        ).map(async ([table, ids]) => {
          if (!ids.length) return [];
          const { data } = await context.supabase
            .from(table)
            .select("id")
            .eq("workspace_id", context.workspaceId)
            .in("id", ids);
          return (data ?? []).map(({ id }) => id);
        }),
      )
    ).flat(),
  );
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const timeFormat = new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: context.workspaceTimezone,
  });
  const days = groupActivityByDay(events ?? [], context.workspaceTimezone);
  const filtered = Boolean(query || filteredClientId || entityType !== "all");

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
            {entityType !== "all" ? <input name="type" type="hidden" value={entityType} /> : null}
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
            <nav
              aria-label="Tipo de atividade"
              className="client-filter-pills history-filters__types"
            >
              {entityOptions.map(([value, label]) => (
                <Link
                  aria-current={entityType === value ? "page" : undefined}
                  href={historyHref(1, pageSize, value)}
                  key={value}
                >
                  {label}
                </Link>
              ))}
            </nav>
          </form>
          {related.truncated || related.failed ? (
            <SearchTruncatedNote failed={related.failed} query={query} />
          ) : null}

          {error ? (
            <p className="panel-card" role="alert">
              Não foi possível carregar o histórico.
            </p>
          ) : events?.length ? (
            <ol className="panel-card activity-days">
              {days.map((day) => (
                <li key={day.date}>
                  <h2 className="activity-day__title">{dayLabel(day.date, today)}</h2>
                  <ul>
                    {day.events.map((event) => {
                      const meta = entityMeta[event.entity_type] ?? {
                        icon: "history" as const,
                        label: "Atividade",
                      };
                      const href = activityHref(event, existing);
                      return (
                        <li className="activity-row" key={event.id}>
                          <span
                            aria-hidden="true"
                            className="activity-row__icon"
                            data-tone={activityTone(event.action)}
                          >
                            <Icon className="size-4" name={meta.icon} />
                          </span>
                          <div className="min-w-0">
                            {href ? (
                              <Link className="activity-row__title" href={href as Route}>
                                {event.summary}
                              </Link>
                            ) : (
                              <p className="activity-row__title">{event.summary}</p>
                            )}
                            <p className="activity-row__meta">
                              {meta.label}
                              {event.clients?.name && event.client_id ? (
                                <>
                                  {" · "}
                                  <Link href={`/clientes/${event.client_id}`}>
                                    {event.clients.name}
                                  </Link>
                                </>
                              ) : null}
                            </p>
                          </div>
                          <time dateTime={event.occurred_at}>
                            {timeFormat.format(new Date(event.occurred_at))}
                          </time>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState
              action={
                filtered ? (
                  <Link className="button button--secondary button--small" href="/historico">
                    Limpar filtros
                  </Link>
                ) : null
              }
              icon="history"
              title={filtered ? "Nenhuma atividade com esses filtros" : "Nenhuma atividade ainda"}
            >
              {filtered
                ? "Tente outra busca, outro cliente ou outro tipo."
                : "O que você cadastrar, cobrar e pagar aparece aqui."}
            </EmptyState>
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
