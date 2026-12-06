import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { createDomain } from "@/app/_actions/mvp";
import { AccountShell } from "@/app/_components/account-shell";
import { SearchTruncatedNote } from "@/app/_components/search-truncated-note";
import { MvpStatusMessage } from "@/app/_components/mvp-status-message";
import { FocusRecord } from "@/components/ui/focus-record";
import { FormPanel } from "@/components/ui/form-panel";
import { Icon } from "@/components/ui/icon";
import { RecordList } from "@/components/ui/record-row";
import { SearchClearField } from "@/components/ui/search-clear-field";
import { clientEntityTypeLabel } from "@/features/clients/entity-schemas";
import { addDays, formatCurrency, isoDateInTimeZone } from "@/features/mvp/format";
import {
  appendIdInFilter,
  isPageBeyondEnd,
  textSearchParts,
  uuidParameter,
} from "@/features/search/list-query";
import { findRelatedRecords } from "@/features/search/related-records";
import { preloadAttentionItems } from "@/features/alerts/attention";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { DomainCard, domainColumnLabels, domainColumns } from "./domain-card";
import { DomainForm } from "./domain-form";

export const metadata: Metadata = { title: "Domínios" };
const pageSize = 40;

const stateFilters = [
  ["all", "Todos"],
  ["expiring", "Vencendo"],
  ["active", "Ativos"],
  ["cancelled", "Cancelados"],
] as const;

export default async function DomainsPage({
  searchParams,
}: {
  searchParams: Promise<{
    action?: string;
    clientId?: string;
    entity?: string;
    focus?: string;
    page?: string;
    q?: string;
    state?: string;
    status?: string;
  }>;
}) {
  const [parameters, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  preloadAttentionItems(context);
  const query = parameters.q?.trim().slice(0, 80) ?? "";
  const state = stateFilters.some(([value]) => value === parameters.state)
    ? parameters.state!
    : "all";
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const nextMonth = addDays(today, 30);
  const filteredClientId = uuidParameter(parameters.clientId);
  const filteredEntityId = uuidParameter(parameters.entity);
  const page = Math.max(1, Number.parseInt(parameters.page ?? "1", 10) || 1);
  const firstRow = (page - 1) * pageSize;

  // A busca por cliente/empresa olha também os arquivados; as listas abaixo são dos seletores.
  const relatedRequest = findRelatedRecords(context.supabase, context.workspaceId, query);
  // Listas de apoio dos seletores, inteiras: o PostgREST corta cada pedido em 1.000.
  const [{ data: clients }, { data: entityRows }, summaryResult] = await Promise.all([
    fetchAllRows((from, to) =>
      context.supabase
        .from("clients")
        .select("id, name, trade_name, email, website, commercial_status")
        .eq("workspace_id", context.workspaceId)
        .is("archived_at", null)
        .order("name")
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      context.supabase
        .from("client_entities")
        .select("id, client_id, display_name, entity_type")
        .eq("workspace_id", context.workspaceId)
        .eq("status", "active")
        .is("archived_at", null)
        .order("display_name")
        .order("id")
        .range(from, to),
    ),
    context.supabase
      .rpc("domain_operational_summary", {
        p_next_week: addDays(today, 7),
        p_today: today,
        p_workspace_id: context.workspaceId,
      })
      .maybeSingle(),
  ]);
  const { data: summary, error: summaryError } = summaryResult;

  let domainsRequest = context.supabase
    .from("domains")
    .select(
      "id, client_id, client_entity_id, domain, registrar, expires_on, auto_renew, cost, payment_responsibility, status, notes, clients(name), client_entities(display_name)",
      { count: "exact" },
    )
    .eq("workspace_id", context.workspaceId)
    .order("expires_on")
    .range(firstRow, firstRow + pageSize - 1);
  if (filteredClientId) domainsRequest = domainsRequest.eq("client_id", filteredClientId);
  if (filteredEntityId) domainsRequest = domainsRequest.eq("client_entity_id", filteredEntityId);
  const related = await relatedRequest;
  if (query) {
    const parts = textSearchParts(
      ["domain", "registrar", "payment_responsibility", "notes"],
      query,
    );
    appendIdInFilter(parts, "client_id", related.clientIds);
    appendIdInFilter(parts, "client_entity_id", related.entityIds);
    domainsRequest = domainsRequest.or(parts.join(","));
  }
  if (state === "active" || state === "cancelled") {
    domainsRequest = domainsRequest.eq("status", state);
  }
  if (state === "expiring") {
    domainsRequest = domainsRequest.eq("status", "active").lte("expires_on", nextMonth);
  }

  const { data: domains, error, count } = await domainsRequest;

  const clientOptions = (clients ?? []).map((client) => ({
    email: client.email,
    id: client.id,
    name: client.name,
    status: client.commercial_status,
    tradeName: client.trade_name,
    website: client.website,
  }));
  const entityOptions = (entityRows ?? []).map((entity) => ({
    clientId: entity.client_id,
    id: entity.id,
    name: entity.display_name,
    typeLabel: clientEntityTypeLabel(entity.entity_type),
  }));

  const rows = domains ?? [];
  const overdue = Number(summary?.overdue ?? 0);
  const dueToday = Number(summary?.due_today ?? 0);
  const dueThisWeek = Number(summary?.due_this_week ?? 0);
  const totalCost = Number(summary?.active_cost ?? 0);
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));
  const domainHref = (targetPage: number) => {
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    if (state !== "all") next.set("state", state);
    if (filteredClientId) next.set("clientId", filteredClientId);
    if (filteredEntityId) next.set("entity", filteredEntityId);
    if (targetPage > 1) next.set("page", String(targetPage));
    const suffix = next.toString();
    return ("/dominios" + (suffix ? "?" + suffix : "")) as never;
  };

  if (page > 1 && isPageBeyondEnd(error)) redirect(domainHref(1));

  return (
    <AccountShell
      description="Acompanhe expirações e responsáveis antes que um domínio fique indisponível."
      title="Domínios"
    >
      <MvpStatusMessage status={parameters.status} />
      <FocusRecord targetId={parameters.focus ? `domain-${parameters.focus}` : undefined} />

      {summaryError ? (
        <p className="panel-card mb-4" role="alert">
          Não foi possível calcular o resumo completo dos domínios.
        </p>
      ) : null}
      <div className="stat-strip mb-4">
        <SummaryCard label="Vencidos" tone="negative" value={String(overdue)} />
        <SummaryCard label="Vencem hoje" tone="warning" value={String(dueToday)} />
        <SummaryCard label="Nesta semana" tone="warning" value={String(dueThisWeek)} />
        <SummaryCard label="Custo anual" tone="brand" value={formatCurrency(totalCost)} />
      </div>

      <form className="panel-card mb-4 grid gap-3 p-3! sm:grid-cols-[1fr_auto]" method="get">
        <label className="relative text-sm font-semibold">
          <span className="sr-only">Buscar domínios</span>
          <Icon
            className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            name="search"
          />
          <SearchClearField
            aria-label="Buscar domínios"
            className="min-h-11 w-full rounded-xl pr-4 pl-9 text-sm"
            defaultValue={query}
            placeholder="Domínio, cliente, empresa, registrador..."
          />
        </label>
        <button className="button button--primary" type="submit">
          Filtrar
        </button>
        <div className="client-filter-pills sm:col-span-2">
          {stateFilters.map(([value, label]) => (
            <a
              aria-current={state === value ? "page" : undefined}
              href={
                query
                  ? `/dominios?q=${encodeURIComponent(query)}&state=${value}`
                  : `/dominios?state=${value}`
              }
              key={value}
            >
              {label}
            </a>
          ))}
        </div>
      </form>
      {related.truncated || related.failed ? (
        <SearchTruncatedNote failed={related.failed} query={query} />
      ) : null}

      <FormPanel
        className="mb-5"
        defaultOpen={parameters.action === "new-domain"}
        id="novo-dominio"
        description="Acompanhe a expiração e saiba quem paga a renovação"
        title="Novo domínio"
        tone="violet"
      >
        <DomainForm action={createDomain} clients={clientOptions} entities={entityOptions} />
      </FormPanel>

      {error ? (
        <p className="panel-card" role="alert">
          Não foi possível carregar os domínios.
        </p>
      ) : rows.length ? (
        <RecordList columns={domainColumns} head={domainColumnLabels}>
          {rows.map((domain) => (
            <DomainCard
              cancelled={domain.status === "cancelled"}
              clientName={domain.clients?.name ?? "Cliente"}
              clients={clientOptions}
              // O alerta leva até o domínio: ele já chega aberto, com os detalhes à vista.
              defaultOpen={parameters.focus === domain.id}
              entities={entityOptions}
              entityName={domain.client_entities?.display_name ?? null}
              key={domain.id}
              today={today}
              domain={{
                autoRenew: domain.auto_renew,
                clientEntityId: domain.client_entity_id,
                clientId: domain.client_id,
                cost: domain.cost === null ? null : Number(domain.cost),
                domain: domain.domain,
                expiresOn: domain.expires_on,
                id: domain.id,
                notes: domain.notes,
                paymentResponsibility: domain.payment_responsibility,
                registrar: domain.registrar,
              }}
            />
          ))}
        </RecordList>
      ) : (
        <section className="empty-state">
          <span className="empty-state__icon">
            <Icon name="globe" />
          </span>
          <strong>Nenhum domínio por aqui</strong>
          <p>
            {query || state !== "all"
              ? "Nenhum domínio corresponde ao filtro atual."
              : "Cadastre o primeiro domínio para ser avisado antes de qualquer expiração."}
          </p>
        </section>
      )}
      {totalPages > 1 ? (
        <nav
          aria-label="Paginação de domínios"
          className="mt-6 flex items-center justify-between gap-3 text-sm"
        >
          {page > 1 ? <Link href={domainHref(page - 1)}>Anterior</Link> : <span />}
          <span>
            Página {Math.min(page, totalPages)} de {totalPages}
          </span>
          {page < totalPages ? <Link href={domainHref(page + 1)}>Próxima</Link> : <span />}
        </nav>
      ) : null}
    </AccountShell>
  );
}

function SummaryCard({
  label,
  tone,
  value,
}: {
  label: string;
  tone: "brand" | "negative" | "warning";
  value: string;
}) {
  return (
    <div
      className="stat-strip__item"
      data-tone={tone}
      data-zero={value === "0" ? "true" : undefined}
    >
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
