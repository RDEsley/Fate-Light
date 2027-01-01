import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { createDomain } from "@/app/_actions/mvp";
import { AccountShell } from "@/app/_components/account-shell";
import { SearchTruncatedNote } from "@/app/_components/search-truncated-note";
import { MvpStatusMessage } from "@/app/_components/mvp-status-message";
import { EmptyState } from "@/components/ui/empty-state";
import { FocusRecord } from "@/components/ui/focus-record";
import { FormPanel } from "@/components/ui/form-panel";
import { ListPagination } from "@/components/ui/list-pagination";
import { Icon, type IconName } from "@/components/ui/icon";
import { CollapsibleRecordGroup } from "@/components/ui/collapsible-record-group";
import { ExportMenu } from "@/components/ui/export-menu";
import { RecordList } from "@/components/ui/record-row";
import { SearchClearField } from "@/components/ui/search-clear-field";
import { clientEntityTypeLabel } from "@/features/clients/entity-schemas";
import {
  domainListRequest,
  domainSelectColumns,
  loadRenewalExpenses,
} from "@/features/domains/domain-list-request";
import {
  domainExpiringLimit,
  domainStateFilters,
  parseDomainState,
} from "@/features/domains/domain-status";
import { exportOptions } from "@/features/export/options";
import { formatCurrency, isoDateInTimeZone } from "@/features/mvp/format";
import { isPageBeyondEnd, uuidParameter } from "@/features/search/list-query";
import { findRelatedRecords } from "@/features/search/related-records";
import { preloadAttentionItems } from "@/features/alerts/attention";
import {
  defaultPageSize,
  pageOfGroups,
  parsePage,
  parsePageSize,
} from "@/features/search/pagination";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { DomainCard, domainColumnLabels, domainColumns } from "./domain-card";
import { DomainForm } from "./domain-form";

export const metadata: Metadata = { title: "Domínios" };

export default async function DomainsPage({
  searchParams,
}: {
  searchParams: Promise<{
    action?: string;
    clientId?: string;
    entity?: string;
    focus?: string;
    page?: string;
    per?: string;
    q?: string;
    state?: string;
    status?: string;
  }>;
}) {
  const [parameters, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  preloadAttentionItems(context);
  const query = parameters.q?.trim().slice(0, 80) ?? "";
  const state = parseDomainState(parameters.state);
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const filteredClientId = uuidParameter(parameters.clientId);
  const filteredEntityId = uuidParameter(parameters.entity);
  const page = parsePage(parameters.page);
  const pageSize = parsePageSize(parameters.per);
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
        // A RPC chama de "semana" o limite que recebe; aqui ele é a janela de 30 dias do filtro
        // "Vencendo", para o número do resumo e a lista contarem a mesma coisa.
        p_next_week: domainExpiringLimit(today),
        p_today: today,
        p_workspace_id: context.workspaceId,
      })
      .maybeSingle(),
  ]);
  const { data: summary, error: summaryError } = summaryResult;

  const related = await relatedRequest;
  const range = (targetState: typeof state) => (from: number, to: number) =>
    domainListRequest(
      context,
      {
        clientId: filteredClientId,
        entityId: filteredEntityId,
        query,
        related,
        state: targetState,
        today,
      },
      { count: true },
    )
      .order("id")
      .range(from, to);
  const domainsPage =
    state === "all"
      ? await pageOfGroups({
          first: range("active"),
          page,
          rest: [range("cancelled")],
          size: pageSize,
        })
      : await range(state)(firstRow, firstRow + pageSize - 1);
  const { data: domains, error, count } = domainsPage;
  const [, cancelledTotal = 0] = "counts" in domainsPage ? domainsPage.counts : [];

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

  // Domínio aberto por um alerta: se cair fora da página, vai ao topo.
  const focusId = uuidParameter(parameters.focus);
  const focused = focusId
    ? await context.supabase
        .from("domains")
        .select(domainSelectColumns)
        .eq("workspace_id", context.workspaceId)
        .eq("id", focusId)
    : null;
  const rows = [
    ...(focused?.data?.filter((row) => !domains?.some((other) => other.id === row.id)) ?? []),
    ...(domains ?? []),
  ];
  const renewalExpenses = await loadRenewalExpenses(
    context,
    rows.filter((domain) => domain.status === "active"),
  );
  const renderDomain = (domain: (typeof rows)[number]) => (
    <DomainCard
      cancelled={domain.status === "cancelled"}
      clientName={domain.client_id ? (domain.clients?.name ?? "Cliente") : null}
      clients={clientOptions}
      // O alerta leva até o domínio: ele já chega aberto, com os detalhes à vista.
      defaultOpen={parameters.focus === domain.id}
      entities={entityOptions}
      entityName={domain.client_entities?.display_name ?? null}
      key={domain.id}
      renewalExpense={renewalExpenses.get(domain.id) ?? null}
      returnTo={`/dominios${listSearch(page)}`}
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
  );
  // Ativos primeiro; os cancelados vão para um bloco recolhível no fim.
  const activeRows = rows.filter((domain) => domain.status !== "cancelled");
  const cancelledRows = rows.filter((domain) => domain.status === "cancelled");
  const filtered = Boolean(query || state !== "all" || filteredClientId || filteredEntityId);
  const overdue = Number(summary?.overdue ?? 0);
  const dueToday = Number(summary?.due_today ?? 0);
  const dueWithinMonth = Number(summary?.due_this_week ?? 0);
  const totalCost = Number(summary?.active_cost ?? 0);
  const listSearch = (targetPage: number, targetSize = pageSize, targetState: string = state) => {
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    if (targetState !== "all") next.set("state", targetState);
    if (filteredClientId) next.set("clientId", filteredClientId);
    if (filteredEntityId) next.set("entity", filteredEntityId);
    if (targetSize !== defaultPageSize) next.set("per", String(targetSize));
    if (targetPage > 1) next.set("page", String(targetPage));
    const suffix = next.toString();
    return suffix ? `?${suffix}` : "";
  };
  const domainHref = (targetPage: number, targetSize = pageSize) =>
    `/dominios${listSearch(targetPage, targetSize)}` as never;
  const stateHref = (targetState: string) => `/dominios${listSearch(1, pageSize, targetState)}`;

  if (page > 1 && (isPageBeyondEnd(error) || (!error && (count ?? 0) <= firstRow))) {
    redirect(domainHref(1));
  }

  return (
    <AccountShell
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <ExportMenu options={exportOptions("/dominios", listSearch(1))} />
          <Link
            className="button button--primary"
            href={"/dominios?action=new-domain#novo-dominio" as Route}
          >
            <Icon className="size-4" name="plus" /> Novo domínio
          </Link>
        </div>
      }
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
      {/* Os números filtram a lista: "Vencidos" abre só os vencidos, e os prazos abrem
          "Vencendo", que mostra tudo o que pede renovação nos próximos 30 dias. */}
      <nav aria-label="Resumo dos domínios" className="stat-strip mb-4">
        <SummaryCard
          current={state === "overdue"}
          href={stateHref("overdue")}
          icon="alert-circle"
          label="Vencidos"
          tone="negative"
          value={String(overdue)}
        />
        <SummaryCard
          href={stateHref("expiring")}
          icon="calendar"
          label="Vencem hoje"
          tone="warning"
          value={String(dueToday)}
        />
        <SummaryCard
          current={state === "expiring"}
          href={stateHref("expiring")}
          icon="history"
          label="Em 30 dias"
          tone="warning"
          value={String(dueWithinMonth)}
        />
        <SummaryCard
          icon="wallet"
          label="Custo anual"
          money
          tone="brand"
          value={formatCurrency(totalCost)}
        />
      </nav>

      <form className="panel-card mb-4 grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3!" method="get">
        {pageSize !== defaultPageSize ? <input name="per" type="hidden" value={pageSize} /> : null}
        {/* Buscar não desfaz o filtro escolhido nem o cliente vindo da ficha. */}
        {state !== "all" ? <input name="state" type="hidden" value={state} /> : null}
        {filteredClientId ? <input name="clientId" type="hidden" value={filteredClientId} /> : null}
        {filteredEntityId ? <input name="entity" type="hidden" value={filteredEntityId} /> : null}
        <label className="relative">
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
        <div className="client-filter-pills col-span-2">
          {domainStateFilters.map(([value, label]) => (
            <a
              aria-current={state === value ? "page" : undefined}
              href={stateHref(value)}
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

      {/* Só aparece quando pedido (botão do topo ou atalho do painel), como em Despesas. */}
      {parameters.action === "new-domain" ? (
        <FormPanel
          className="mb-5"
          defaultOpen
          id="novo-dominio"
          description="Acompanhe a expiração e saiba quem paga a renovação"
          title="Novo domínio"
          tone="violet"
        >
          <DomainForm action={createDomain} clients={clientOptions} entities={entityOptions} />
        </FormPanel>
      ) : null}

      {error ? (
        <p className="panel-card" role="alert">
          Não foi possível carregar os domínios.
        </p>
      ) : rows.length ? (
        <RecordList columns={domainColumns} head={domainColumnLabels}>
          {activeRows.map(renderDomain)}
          {cancelledRows.length ? (
            state === "all" ? (
              <CollapsibleRecordGroup
                count={Math.max(cancelledTotal, cancelledRows.length)}
                forceOpen={cancelledRows.some((domain) => domain.id === parameters.focus)}
                shown={cancelledRows.length}
                storageKey="domains-cancelled"
                title="Cancelados"
              >
                {cancelledRows.map(renderDomain)}
              </CollapsibleRecordGroup>
            ) : (
              cancelledRows.map(renderDomain)
            )
          ) : null}
        </RecordList>
      ) : (
        <EmptyState
          action={
            filtered ? (
              <Link className="button button--secondary button--small" href="/dominios">
                Limpar filtros
              </Link>
            ) : null
          }
          icon="globe"
          title={filtered ? "Nenhum domínio com esses filtros" : "Nenhum domínio por aqui"}
        >
          {filtered
            ? "Tente outra busca ou outra situação."
            : "Cadastre o primeiro domínio para ser avisado antes de qualquer expiração."}
        </EmptyState>
      )}
      <ListPagination
        hrefFor={domainHref}
        label="Paginação de domínios"
        page={page}
        size={pageSize}
        total={count ?? 0}
      />
    </AccountShell>
  );
}

function SummaryCard({
  current = false,
  href,
  icon,
  label,
  money = false,
  tone,
  value,
}: {
  current?: boolean;
  href?: string;
  icon: IconName;
  label: string;
  money?: boolean;
  tone: "brand" | "negative" | "warning";
  value: string;
}) {
  const content = (
    <>
      <span className="inline-flex items-center gap-1.5">
        <Icon className="size-4" name={icon} /> {label}
      </span>
      <strong data-financial-value={money ? "" : undefined}>{value}</strong>
    </>
  );
  const shared = {
    className: "stat-strip__item",
    "data-tone": tone,
    "data-zero": value === "0" ? "true" : undefined,
  };
  return href ? (
    <a {...shared} aria-current={current ? "true" : undefined} href={href}>
      {content}
    </a>
  ) : (
    <div {...shared}>{content}</div>
  );
}
