import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountShell } from "@/app/_components/account-shell";
import { ListPeriodBar, ListPeriodNote, ListPeriodPills } from "@/app/_components/list-period-bar";
import { SearchTruncatedNote } from "@/app/_components/search-truncated-note";
import { MvpStatusMessage } from "@/app/_components/mvp-status-message";
import { DueSummaryStrip } from "@/components/ui/due-summary-strip";
import { FormPanel } from "@/components/ui/form-panel";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { ListPagination } from "@/components/ui/list-pagination";
import { RecordList } from "@/components/ui/record-row";
import { CollapsibleRecordGroup } from "@/components/ui/collapsible-record-group";
import { SearchClearField } from "@/components/ui/search-clear-field";
import {
  type ChargeDueWindow,
  type ChargeListFilters,
  type ChargeStatus,
  chargeByIdRequest,
  chargeListRequest,
  chargeTotalsRequest,
  chargeSearchFilter,
  chargeStateFilters,
  parseChargeState,
} from "@/features/charges/list-request";
import { newestResolvedFirst } from "@/features/charges/resolution-order";
import { clientEntityTypeLabel } from "@/features/clients/entity-schemas";
import { toFiscalDocumentKind } from "@/features/documents/fiscal-document";
import { summarizeDue } from "@/features/mvp/due-summary";
import { addDays, isoDateInTimeZone, isoDateOfInstant } from "@/features/mvp/format";
import { ownRevenue } from "@/features/mvp/schemas";
import { isPageBeyondEnd, uuidParameter } from "@/features/search/list-query";
import {
  currentMonthPeriod,
  periodInstants,
  resolveListPeriod,
  writeListPeriod,
  type ListPeriod,
} from "@/features/search/list-period";
import { findRelatedRecords } from "@/features/search/related-records";
import {
  buildManualReminder,
  loadManualReminderSources,
} from "@/features/whatsapp/manual-reminder";
import {
  defaultPageSize,
  pageOfSections,
  parsePage,
  parsePageSize,
} from "@/features/search/pagination";
import { preloadAttentionItems } from "@/features/alerts/attention";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { ExportMenu } from "@/components/ui/export-menu";
import { exportOptions } from "@/features/export/options";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { ChargeClientPicker } from "./charge-client-picker";
import { ChargeRow, chargeListColumns, chargeListLabels } from "./charge-row";
import { FocusCharge } from "./focus-charge";

export const metadata: Metadata = { title: "Cobranças" };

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
    per?: string;
    /** `all` é "Tudo"; `month`, o mês atual. Datas escolhidas vão em `from` e `to`. */
    period?: string;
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
  const state = parseChargeState(parameters.state);
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const nextWeek = addDays(today, 7);
  const page = parsePage(parameters.page);
  const pageSize = parsePageSize(parameters.per);
  const firstRow = (page - 1) * pageSize;
  // Recorte de datas: pendente pelo vencimento, paga pelo dia do pagamento e cancelada pelo dia
  // do cancelamento, no fuso do workspace. É o destino dos cartões do painel.
  const narrowed = Boolean(query || state !== "all" || filteredClientId || filteredEntityId);
  const period = resolveListPeriod(parameters, { narrowed, today });

  const relatedSearch = await findRelatedRecords(context.supabase, context.workspaceId, query);

  // Em "Todos", duas consultas de propósito: pendentes sobem ordenadas pelo vencimento
  // mais próximo, resolvidas descem ordenadas pela mais recente. Um único `order` não
  // expressa isso, e ordenar só no cliente deixaria o corte de 100 registros descartar
  // pendências antigas. `status` ausente significa "tudo que não está pendente"; quando
  // ele vem, o recorte vai no banco — filtrar em memória depois do `limit` fazia "Pagas"
  // mostrar só o que sobrasse das 100 resolvidas mais recentes, que podiam ser todas
  // canceladas.
  const filters: ChargeListFilters = {
    clientId: filteredClientId,
    entityId: filteredEntityId,
    instants: period ? periodInstants(period, context.workspaceTimezone) : null,
    nextWeek,
    period,
    search: chargeSearchFilter(query, relatedSearch),
    today,
  };
  const range =
    (status: ChargeStatus, window: ChargeDueWindow | null = null) =>
    (from: number, to: number) =>
      chargeListRequest(context, filters, status, window).range(from, to);
  const lastRow = firstRow + pageSize - 1;
  const chargesRequest =
    state === "all"
      ? pageOfSections({
          page,
          sections: [
            { reads: [range("pending")] },
            { reads: [range("pending", "courtesy")] },
            { merge: newestResolvedFirst, reads: [range("paid"), range("cancelled")] },
          ],
          size: pageSize,
        })
      : state === "overdue" || state === "next7" || state === "undated" || state === "courtesy"
        ? range("pending", state)(firstRow, lastRow)
        : range(state)(firstRow, lastRow);

  const totals = (status: "paid" | "pending") =>
    fetchAllRows((from, to) => chargeTotalsRequest(context, filters, status).range(from, to));
  const [chargesPage, { data: entityRows }, pendingTotals, paidTotals, { data: clientRows }] =
    await Promise.all([
      chargesRequest,
      // Empresas ativas de todos os clientes: a edição da cobrança oferece a troca.
      context.supabase
        .from("client_entities")
        .select("id, client_id, display_name, entity_type")
        .eq("workspace_id", context.workspaceId)
        .is("archived_at", null)
        .order("display_name"),
      totals("pending"),
      totals("paid"),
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
  const { count, data: rows, error } = chargesPage;
  const [, courtesyTotal = 0, resolvedTotal = 0] =
    "counts" in chargesPage ? chargesPage.counts : [];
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
            revenue: ownRevenue(row),
          })),
          today,
        );
  // Cobrança aberta por um alerta ou depois de salvar: se cair fora da página, vai ao topo.
  const focusId = uuidParameter(parameters.focus);
  const focused = focusId ? await chargeByIdRequest(context, focusId) : null;
  const charges = [
    ...(focused?.data?.filter((row) => !rows?.some((other) => other.id === row.id)) ?? []),
    ...(rows ?? []),
  ];
  const reminderSources = await loadManualReminderSources(
    context,
    charges
      .filter((charge) => charge.status === "pending")
      .map((charge) => ({ clientId: charge.client_id ?? "", id: charge.id })),
  );
  const entityOptions = (entityRows ?? []).map((entity) => ({
    clientId: entity.client_id,
    id: entity.id,
    name: entity.display_name,
    typeLabel: clientEntityTypeLabel(entity.entity_type),
  }));
  const total = count ?? 0;
  const chargeSearch = (
    targetPage: number,
    targetState = state,
    // `default` não grava nada: a lista volta ao período com que abriria sozinha.
    targetPeriod: ListPeriod | "default" | null = period,
    targetSize = pageSize,
  ) => {
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    if (targetState !== "all") next.set("state", targetState);
    if (filteredClientId) next.set("clientId", filteredClientId);
    if (filteredEntityId) next.set("entity", filteredEntityId);
    if (targetPeriod !== "default") {
      const targetNarrowed = Boolean(
        query || targetState !== "all" || filteredClientId || filteredEntityId,
      );
      writeListPeriod(next, targetPeriod, targetNarrowed);
    }
    if (targetSize !== defaultPageSize) next.set("per", String(targetSize));
    if (targetPage > 1) next.set("page", String(targetPage));
    const suffix = next.toString();
    return suffix ? `?${suffix}` : "";
  };
  const chargeHref = (
    targetPage: number,
    targetState = state,
    targetPeriod: ListPeriod | "default" | null = period,
  ) => `/cobrancas${chargeSearch(targetPage, targetState, targetPeriod)}` as never;

  if (page > 1 && (isPageBeyondEnd(error) || (!error && total <= firstRow))) {
    redirect(chargeHref(1));
  }

  const renderCharge = (charge: (typeof charges)[number]) => (
    <ChargeRow
      key={charge.id}
      charge={{
        additionalFee: charge.additional_fee,
        additionalFeeIsRevenue: charge.additional_fee_is_revenue,
        cancelReason: charge.cancel_reason,
        cancelReasonCode: charge.cancel_reason_code,
        clientId: charge.client_id ?? "",
        productId: charge.product_id,
        clientName: charge.own_products?.name ?? charge.clients?.name,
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
        paidAt: charge.paid_at ? isoDateOfInstant(charge.paid_at, context.workspaceTimezone) : null,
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
      returnTo={`/cobrancas${chargeSearch(page)}`}
      today={today}
      whatsapp={buildManualReminder(
        {
          clientId: charge.client_id ?? "",
          description: charge.description,
          dueDate: charge.due_date,
          grossTotal: charge.gross_total,
          remindedAt: reminderSources.remindedAt.get(charge.id) ?? null,
          status: charge.status,
        },
        reminderSources.contacts.get(charge.client_id ?? ""),
        reminderSources.settings,
        today,
        context.workspaceTimezone,
      )}
    />
  );
  // Pendentes primeiro; cortesias a confirmar e resolvidas vão para blocos que dá para recolher.
  const isOpenCourtesy = (charge: (typeof charges)[number]) =>
    charge.status === "pending" && Number(charge.gross_total) === 0;
  const open = charges.filter(
    (charge) => state !== "all" || (charge.status === "pending" && !isOpenCourtesy(charge)),
  );
  const courtesies = state === "all" ? charges.filter(isOpenCourtesy) : [];
  const done = state === "all" ? charges.filter((charge) => charge.status !== "pending") : [];
  const customPeriod = period && !period.month ? period : null;
  const filtered = narrowed || Boolean(customPeriod);

  return (
    <AccountShell
      actions={
        <div className="flex flex-wrap gap-2">
          <Link className="button button--secondary" href="/cobrancas/conciliar">
            <Icon className="size-4" name="upload" /> Conciliar extrato
          </Link>
          <Link
            className="button button--secondary"
            href={"/produtos?action=receipt#registrar" as Route}
            title="Receita de um produto da própria empresa"
          >
            <Icon className="size-4" name="trend-up" /> Registrar recebimento
          </Link>
          <ExportMenu options={exportOptions("/cobrancas", chargeSearch(1))} />
          <Link
            className="button button--primary"
            href={"/cobrancas?action=new-charge#nova-cobranca" as Route}
          >
            <Icon className="size-4" name="plus" /> Nova cobrança
          </Link>
        </div>
      }
      description="Acompanhe cobranças pendentes e resolvidas e receba sem sair da lista."
      title="Cobranças"
    >
      <MvpStatusMessage
        action={
          parameters.status === "paid"
            ? { href: "/financeiro/organizar", label: "Separar este dinheiro" }
            : undefined
        }
        status={parameters.status}
      />
      <FocusCharge chargeId={parameters.focus} />

      {summary ? (
        <DueSummaryStrip
          hrefs={{
            overdue: chargeHref(1, "overdue"),
            paid: chargeHref(1, "paid"),
            upcoming: chargeHref(1, "pending"),
          }}
          paidLabel={period?.month ? "Recebido no mês" : "Recebido"}
          summary={summary}
        />
      ) : null}

      <form className="panel-card list-filters" method="get">
        <div className="list-filters__top">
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
          {filteredClientId ? (
            <input name="clientId" type="hidden" value={filteredClientId} />
          ) : null}
          {filteredEntityId ? <input name="entity" type="hidden" value={filteredEntityId} /> : null}
          {state !== "all" ? <input name="state" type="hidden" value={state} /> : null}
          {pageSize !== defaultPageSize ? (
            <input name="per" type="hidden" value={pageSize} />
          ) : null}
          {customPeriod?.start ? (
            <input name="from" type="hidden" value={customPeriod.start} />
          ) : null}
          {customPeriod?.end ? <input name="to" type="hidden" value={customPeriod.end} /> : null}
          <ListPeriodBar
            baseHref={chargeHref(1, state, "default")}
            clearHref={chargeHref(1, state, "default")}
            period={period}
            today={today}
          />
          <button className="button button--primary" type="submit">
            Filtrar
          </button>
        </div>
        <div className="list-filters__chips">
          <ListPeriodPills
            allHref={chargeHref(1, state, null)}
            monthHref={chargeHref(1, state, currentMonthPeriod(today))}
            period={period}
          />
          <nav aria-label="Filtrar por situação" className="client-filter-pills">
            {chargeStateFilters.map(([value, label]) => (
              <Link
                aria-current={state === value ? "page" : undefined}
                href={chargeHref(1, value)}
                key={value}
              >
                {label}
              </Link>
            ))}
          </nav>
          {period ? (
            <ListPeriodNote
              note={
                period.month
                  ? "Vence ou foi pago neste mês, mais o que ficou atrasado ou sem data."
                  : "Pendentes pelo vencimento, pagas pelo dia do pagamento."
              }
            />
          ) : null}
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

      {/* Só aparece quando pedido (botão do topo ou atalho do painel): fechado, ele ocupava
          uma faixa inteira entre os filtros e a lista. */}
      {parameters.action === "new-charge" ? (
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
      ) : null}

      {error ? (
        <p className="panel-card" role="alert">
          Não foi possível carregar as cobranças.
        </p>
      ) : charges.length ? (
        <RecordList columns={chargeListColumns} head={chargeListLabels}>
          {open.map(renderCharge)}
          {courtesies.length ? (
            <CollapsibleRecordGroup
              count={Math.max(courtesyTotal, courtesies.length)}
              forceOpen={courtesies.some((charge) => charge.id === parameters.focus)}
              icon="info"
              shown={courtesies.length}
              storageKey="charges-courtesy"
              title="Cortesias a confirmar"
            >
              {courtesies.map(renderCharge)}
            </CollapsibleRecordGroup>
          ) : null}
          {done.length ? (
            state === "all" ? (
              <CollapsibleRecordGroup
                count={Math.max(resolvedTotal, done.length)}
                forceOpen={done.some((charge) => charge.id === parameters.focus)}
                shown={done.length}
                storageKey="charges-resolved"
                title="Resolvidas"
              >
                {done.map(renderCharge)}
              </CollapsibleRecordGroup>
            ) : (
              done.map(renderCharge)
            )
          ) : null}
        </RecordList>
      ) : (
        <EmptyState
          action={
            filtered ? (
              <Link className="button button--secondary button--small" href="/cobrancas">
                Limpar filtros
              </Link>
            ) : period ? (
              <Link
                className="button button--secondary button--small"
                href={chargeHref(1, state, null)}
              >
                Ver tudo
              </Link>
            ) : null
          }
          icon="receipt"
          title={
            filtered
              ? "Nenhuma cobrança com esses filtros"
              : period
                ? "Nenhuma cobrança neste mês"
                : "Nenhuma cobrança por aqui"
          }
        >
          {filtered
            ? "Tente outra busca, outra situação ou outro período."
            : "Aplique um serviço na ficha de um cliente ou crie uma cobrança avulsa."}
        </EmptyState>
      )}
      <ListPagination
        hrefFor={(targetPage, targetSize) =>
          `/cobrancas${chargeSearch(targetPage, state, period, targetSize)}`
        }
        label="Paginação de cobranças"
        page={page}
        size={pageSize}
        total={total}
      />
    </AccountShell>
  );
}
