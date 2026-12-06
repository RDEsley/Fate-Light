import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Fragment } from "react";

import { AccountShell } from "@/app/_components/account-shell";
import { ListPeriodBar } from "@/app/_components/list-period-bar";
import { SearchTruncatedNote } from "@/app/_components/search-truncated-note";
import { MvpStatusMessage } from "@/app/_components/mvp-status-message";
import { DueSummaryStrip } from "@/components/ui/due-summary-strip";
import { FormPanel } from "@/components/ui/form-panel";
import { Icon } from "@/components/ui/icon";
import { RecordGroup, RecordList } from "@/components/ui/record-row";
import { SearchClearField } from "@/components/ui/search-clear-field";
import { newestResolvedFirst } from "@/features/charges/resolution-order";
import { clientEntityTypeLabel } from "@/features/clients/entity-schemas";
import { toFiscalDocumentKind } from "@/features/documents/fiscal-document";
import { paidSinceForMonth, summarizeDue } from "@/features/mvp/due-summary";
import { addDays, isoDateInTimeZone, isoDateOfInstant } from "@/features/mvp/format";
import { ownRevenue } from "@/features/mvp/schemas";
import {
  appendIdInFilter,
  isPageBeyondEnd,
  textSearchParts,
  uuidParameter,
} from "@/features/search/list-query";
import { parseListPeriod, periodInstants } from "@/features/search/list-period";
import { findRelatedRecords } from "@/features/search/related-records";
import { preloadAttentionItems } from "@/features/alerts/attention";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { ChargeClientPicker } from "./charge-client-picker";
import { ChargeRow, chargeListColumns, chargeListLabels } from "./charge-row";
import { FocusCharge } from "./focus-charge";

export const metadata: Metadata = { title: "Cobranças" };

// Vencidas e próximos 7 dias são recortes das pendentes, com os mesmos nomes de Despesas.
const stateFilters = [
  ["all", "Todas"],
  ["pending", "Pendentes"],
  ["overdue", "Vencidas"],
  ["next7", "Próximos 7 dias"],
  ["undated", "Sem data"],
  ["paid", "Pagas"],
  ["cancelled", "Canceladas"],
] as const;
type StateFilter = (typeof stateFilters)[number][0];
const pageSize = 50;

export default async function ChargesPage({
  searchParams,
}: {
  searchParams: Promise<{
    action?: string;
    clientId?: string;
    entity?: string;
    focus?: string;
    from?: string;
    page?: string;
    q?: string;
    state?: string;
    status?: string;
    to?: string;
  }>;
}) {
  const [parameters, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  preloadAttentionItems(context);
  const query = parameters.q?.trim().slice(0, 80) ?? "";
  const filteredClientId = uuidParameter(parameters.clientId);
  const filteredEntityId = uuidParameter(parameters.entity);
  const state: StateFilter =
    stateFilters.find(([value]) => value === parameters.state)?.[0] ?? "all";
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const nextWeek = addDays(today, 7);
  const page = Math.max(1, Number.parseInt(parameters.page ?? "1", 10) || 1);
  const firstRow = (page - 1) * pageSize;
  // Recorte de datas: pendente pelo vencimento, paga pelo dia do pagamento e cancelada pelo dia
  // do cancelamento, no fuso do workspace. É o destino dos cartões do painel.
  const period = parseListPeriod(parameters.from, parameters.to);
  const instants = period ? periodInstants(period, context.workspaceTimezone) : null;
  const chargeColumns =
    "id, client_id, client_entity_id, client_service_id, description, notes, due_date, created_at, company_revenue, media_budget, additional_fee, additional_fee_is_revenue, gross_total, status, paid_at, cancelled_at, payment_method, delay_reason, delay_reason_code, delay_recorded_at, cancel_reason, cancel_reason_code, clients(name), client_entities(display_name), client_services(billing_type, installment_count), fiscal_documents(id, kind, created_at, mime_type, size_bytes)";

  const relatedSearch = await findRelatedRecords(context.supabase, context.workspaceId, query);

  // Em "Todos", duas consultas de propósito: pendentes sobem ordenadas pelo vencimento
  // mais próximo, resolvidas descem ordenadas pela mais recente. Um único `order` não
  // expressa isso, e ordenar só no cliente deixaria o corte de 100 registros descartar
  // pendências antigas. `status` ausente significa "tudo que não está pendente"; quando
  // ele vem, o recorte vai no banco — filtrar em memória depois do `limit` fazia "Pagas"
  // mostrar só o que sobrasse das 100 resolvidas mais recentes, que podiam ser todas
  // canceladas.
  const buildRequest = (
    status: "cancelled" | "paid" | "pending",
    paginated = false,
    window: "next7" | "overdue" | "undated" | null = null,
  ) => {
    let request = context.supabase
      .from("charges")
      .select(chargeColumns, { count: "exact" })
      .eq("workspace_id", context.workspaceId)
      .eq("status", status)
      .order(status === "pending" ? "due_date" : status === "paid" ? "paid_at" : "cancelled_at", {
        ascending: status === "pending",
        nullsFirst: false,
      });
    if (filteredClientId) request = request.eq("client_id", filteredClientId);
    if (filteredEntityId) request = request.eq("client_entity_id", filteredEntityId);
    if (window === "overdue") request = request.lt("due_date", today);
    if (window === "next7") request = request.gte("due_date", today).lte("due_date", nextWeek);
    if (window === "undated") request = request.is("due_date", null);
    if (period && status === "pending") {
      if (period.start) request = request.gte("due_date", period.start);
      if (period.end) request = request.lte("due_date", period.end);
    }
    if (instants && status !== "pending") {
      const column = status === "paid" ? "paid_at" : "cancelled_at";
      if (instants.gte) request = request.gte(column, instants.gte);
      if (instants.lt) request = request.lt(column, instants.lt);
    }
    request = paginated
      ? request.range(firstRow, firstRow + pageSize - 1)
      : request.limit(status === "pending" ? 200 : 100);
    if (query) {
      const parts = textSearchParts(
        ["description", "payment_method", "notes", "delay_reason", "cancel_reason"],
        query,
      );
      appendIdInFilter(parts, "client_id", relatedSearch.clientIds);
      appendIdInFilter(parts, "client_entity_id", relatedSearch.entityIds);
      request = request.or(parts.join(","));
    }
    return request;
  };

  const chargesRequest =
    state === "all"
      ? Promise.all([
          buildRequest("pending"),
          buildRequest("paid"),
          buildRequest("cancelled"),
        ]).then(([open, paid, cancelled]) => ({
          data: [
            ...(open.data ?? []),
            ...newestResolvedFirst([...(paid.data ?? []), ...(cancelled.data ?? [])]).slice(0, 100),
          ],
          count: (open.count ?? 0) + (paid.count ?? 0) + (cancelled.count ?? 0),
          error: open.error ?? paid.error ?? cancelled.error,
          hidden: {
            cancelled: Math.max(0, (cancelled.count ?? 0) - 100),
            paid: Math.max(0, (paid.count ?? 0) - 100),
            pending: Math.max(0, (open.count ?? 0) - 200),
          },
        }))
      : (state === "overdue" || state === "next7" || state === "undated"
          ? buildRequest("pending", true, state)
          : buildRequest(state, true)
        ).then((result) => ({
          ...result,
          hidden: null,
        }));

  // Totais do topo: todas as pendentes e as pagas do mês, sem o corte de 200 da lista. Seguem
  // o filtro de cliente/empresa, não a busca de texto.
  const summaryRows = (status: "paid" | "pending") => (from: number, to: number) => {
    let request = context.supabase
      .from("charges")
      .select(
        "id, gross_total, company_revenue, additional_fee, additional_fee_is_revenue, due_date, paid_at",
      )
      .eq("workspace_id", context.workspaceId)
      .eq("status", status);
    if (status === "paid") request = request.gte("paid_at", paidSinceForMonth(today));
    if (filteredClientId) request = request.eq("client_id", filteredClientId);
    if (filteredEntityId) request = request.eq("client_entity_id", filteredEntityId);
    return request.order("id").range(from, to);
  };
  const [
    { data: charges, error, count, hidden },
    { data: entityRows },
    pendingTotals,
    paidTotals,
    { data: clientRows },
  ] = await Promise.all([
    chargesRequest,
    // Empresas ativas de todos os clientes: a edição da cobrança oferece a troca.
    context.supabase
      .from("client_entities")
      .select("id, client_id, display_name, entity_type")
      .eq("workspace_id", context.workspaceId)
      .is("archived_at", null)
      .order("display_name"),
    fetchAllRows(summaryRows("pending")),
    fetchAllRows(summaryRows("paid")),
    // Clientes para "Nova cobrança": escolher aqui e continuar na ficha.
    fetchAllRows((from, to) =>
      context.supabase
        .from("clients")
        .select("id, name, trade_name, commercial_status")
        .eq("workspace_id", context.workspaceId)
        .is("archived_at", null)
        .order("name")
        .order("id")
        .range(from, to),
    ),
  ]);
  const summary =
    pendingTotals.error || paidTotals.error
      ? null
      : summarizeDue(
          pendingTotals.data.map((row) => ({
            amount: row.gross_total,
            due_date: row.due_date,
            revenue: ownRevenue(row),
          })),
          paidTotals.data.map((row) => ({
            amount: row.gross_total,
            paid_at: row.paid_at,
            revenue: ownRevenue(row),
          })),
          today,
          context.workspaceTimezone,
        );
  const entityOptions = (entityRows ?? []).map((entity) => ({
    clientId: entity.client_id,
    id: entity.id,
    name: entity.display_name,
    typeLabel: clientEntityTypeLabel(entity.entity_type),
  }));
  const totalPages = state === "all" ? 1 : Math.max(1, Math.ceil((count ?? 0) / pageSize));
  const chargeHref = (targetPage: number, targetState = state, keepPeriod = true) => {
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    if (targetState !== "all") next.set("state", targetState);
    if (filteredClientId) next.set("clientId", filteredClientId);
    if (filteredEntityId) next.set("entity", filteredEntityId);
    if (keepPeriod && period?.start) next.set("from", period.start);
    if (keepPeriod && period?.end) next.set("to", period.end);
    if (targetPage > 1) next.set("page", String(targetPage));
    const suffix = next.toString();
    return `/cobrancas${suffix ? `?${suffix}` : ""}` as never;
  };

  if (page > 1 && isPageBeyondEnd(error)) redirect(chargeHref(1));

  return (
    <AccountShell
      description="Acompanhe cobranças pendentes e resolvidas e receba sem sair da lista."
      title="Cobranças"
    >
      <MvpStatusMessage status={parameters.status} />
      <FocusCharge chargeId={parameters.focus} />

      {summary ? <DueSummaryStrip paidLabel="Recebido no mês" summary={summary} /> : null}

      <div className="page-toolbar">
        <Link className="button button--secondary button--small" href="/cobrancas/conciliar">
          <Icon className="size-4" name="upload" /> Conciliar extrato do banco
        </Link>
      </div>

      <form className="panel-card mb-4 grid gap-3 p-3! sm:grid-cols-[1fr_auto]" method="get">
        <label className="relative">
          <span className="sr-only">Buscar cobranças</span>
          <Icon
            className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            name="search"
          />
          <SearchClearField
            aria-label="Buscar cobranças"
            className="min-h-11 w-full rounded-xl pr-4 pl-9 text-sm"
            defaultValue={query}
            placeholder="Descrição, cliente, empresa, pagamento..."
          />
        </label>
        {filteredClientId ? <input name="clientId" type="hidden" value={filteredClientId} /> : null}
        {filteredEntityId ? <input name="entity" type="hidden" value={filteredEntityId} /> : null}
        {state !== "all" ? <input name="state" type="hidden" value={state} /> : null}
        {period?.start ? <input name="from" type="hidden" value={period.start} /> : null}
        {period?.end ? <input name="to" type="hidden" value={period.end} /> : null}
        <button className="button button--primary" type="submit">
          Filtrar
        </button>
        <nav aria-label="Filtrar por situação" className="client-filter-pills sm:col-span-2">
          {stateFilters.map(([value, label]) => (
            <Link
              aria-current={state === value ? "page" : undefined}
              href={chargeHref(1, value)}
              key={value}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="sm:col-span-2">
          <ListPeriodBar
            baseHref={chargeHref(1, state, false)}
            clearHref={chargeHref(1, state, false)}
            note="Pendentes pelo vencimento, pagas pelo dia do pagamento."
            period={period}
            today={today}
          />
        </div>
      </form>
      {relatedSearch.truncated || relatedSearch.failed ? (
        <SearchTruncatedNote failed={relatedSearch.failed} query={query} />
      ) : null}

      {filteredClientId ? (
        <aside className="helper-note mb-4" role="status">
          <Icon className="size-4" name="info" />
          <span>
            Mostrando cobranças deste cliente
            {filteredEntityId ? " e desta empresa/marca" : ""}.{" "}
            <Link href="/cobrancas">Ver todas</Link> ·{" "}
            {filteredEntityId ? (
              <>
                <Link href={`/cobrancas?clientId=${filteredClientId}`}>Ver o cliente inteiro</Link>{" "}
                ·{" "}
              </>
            ) : null}
            <Link href={`/clientes/${filteredClientId}?action=new-charge#cobranca-avulsa`}>
              Nova cobrança avulsa na ficha
            </Link>
          </span>
        </aside>
      ) : null}

      {/* Mesmo lugar de "Nova despesa" e "Novo domínio": depois da busca e dos filtros. */}
      <FormPanel
        className="mb-5"
        defaultOpen={parameters.action === "new-charge"}
        description="Escolha o cliente e continue na ficha dele"
        id="nova-cobranca"
        title="Nova cobrança"
        tone="warning"
      >
        <ChargeClientPicker
          clients={clientRows.map((client) => ({
            id: client.id,
            name: client.name,
            status: client.commercial_status,
            tradeName: client.trade_name,
          }))}
          defaultClientId={filteredClientId ?? undefined}
        />
      </FormPanel>

      {state === "all" && hidden && (hidden.pending || hidden.paid || hidden.cancelled) ? (
        <aside className="helper-note mb-4" role="status">
          <Icon className="size-4" name="info" />
          <span>
            Esta visão resume as 200 pendentes mais próximas e as 100 resolvidas mais recentes. Para
            navegar por todo o histórico, use os filtros de{" "}
            <Link href="/cobrancas?state=pending">pendentes</Link>,{" "}
            <Link href="/cobrancas?state=paid">pagas</Link> ou{" "}
            <Link href="/cobrancas?state=cancelled">canceladas</Link>.
          </span>
        </aside>
      ) : null}

      {error ? (
        <p className="panel-card" role="alert">
          Não foi possível carregar as cobranças.
        </p>
      ) : charges?.length ? (
        <RecordList columns={chargeListColumns} head={chargeListLabels}>
          {charges.map((charge, index) => {
            // A primeira cobrança já resolvida marca a fronteira entre "a fazer" e
            // "feito" — é o que mostra para onde a cobrança recém-paga foi.
            const startsResolved =
              charge.status !== "pending" && charges[index - 1]?.status === "pending";
            return (
              <Fragment key={charge.id}>
                {startsResolved ? (
                  <RecordGroup>
                    <Icon className="size-4" name="check" /> Resolvidas
                  </RecordGroup>
                ) : null}
                <ChargeRow
                  charge={{
                    additionalFee: charge.additional_fee,
                    additionalFeeIsRevenue: charge.additional_fee_is_revenue,
                    cancelReason: charge.cancel_reason,
                    cancelReasonCode: charge.cancel_reason_code,
                    clientId: charge.client_id,
                    clientName: charge.clients?.name,
                    clientServiceId: charge.client_service_id,
                    companyRevenue: charge.company_revenue,
                    createdAt: isoDateOfInstant(charge.created_at, context.workspaceTimezone),
                    delayReason: charge.delay_reason,
                    description: charge.description,
                    documents: (charge.fiscal_documents ?? []).map((document) => ({
                      createdAt: isoDateOfInstant(document.created_at, context.workspaceTimezone),
                      id: document.id,
                      kind: toFiscalDocumentKind(document.kind),
                      mimeType: document.mime_type,
                      sizeBytes: document.size_bytes,
                    })),
                    dueDate: charge.due_date,
                    entityId: charge.client_entity_id,
                    entityName: charge.client_entities?.display_name,
                    grossTotal: charge.gross_total,
                    id: charge.id,
                    mediaBudget: charge.media_budget,
                    notes: charge.notes,
                    paidAt: charge.paid_at
                      ? isoDateOfInstant(charge.paid_at, context.workspaceTimezone)
                      : null,
                    paymentMethod: charge.payment_method,
                    service: charge.client_services
                      ? {
                          billingType: charge.client_services.billing_type,
                          installmentCount: charge.client_services.installment_count,
                        }
                      : null,
                    status: charge.status,
                  }}
                  // O alerta leva até a cobrança: ela já chega aberta, com os detalhes à vista.
                  defaultOpen={parameters.focus === charge.id}
                  entities={entityOptions}
                  returnTo="/cobrancas"
                  today={today}
                />
              </Fragment>
            );
          })}
        </RecordList>
      ) : (
        <section className="empty-state">
          <span className="empty-state__icon">
            <Icon name="receipt" />
          </span>
          <strong>Nenhuma cobrança por aqui</strong>
          <p>
            {query || state !== "all"
              ? "Nenhuma cobrança corresponde ao filtro atual."
              : "Aplique um serviço na ficha de um cliente ou crie uma cobrança avulsa por lá."}
          </p>
        </section>
      )}
      {totalPages > 1 ? (
        <nav
          aria-label="Paginação de cobranças"
          className="mt-6 flex items-center justify-between gap-3 text-sm"
        >
          {page > 1 ? <Link href={chargeHref(page - 1)}>Anterior</Link> : <span />}
          <span>
            Página {Math.min(page, totalPages)} de {totalPages}
          </span>
          {page < totalPages ? <Link href={chargeHref(page + 1)}>Próxima</Link> : <span />}
        </nav>
      ) : null}
    </AccountShell>
  );
}
