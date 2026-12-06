import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Fragment } from "react";

import { AccountShell } from "@/app/_components/account-shell";
import { ListPeriodBar } from "@/app/_components/list-period-bar";
import { SearchTruncatedNote } from "@/app/_components/search-truncated-note";
import { MvpStatusMessage } from "@/app/_components/mvp-status-message";
import { DueSummaryStrip } from "@/components/ui/due-summary-strip";
import { FocusRecord } from "@/components/ui/focus-record";
import { FormPanel } from "@/components/ui/form-panel";
import { Icon } from "@/components/ui/icon";
import { RecordGroup, RecordList } from "@/components/ui/record-row";
import { SearchClearField } from "@/components/ui/search-clear-field";
import { clientEntityTypeLabel } from "@/features/clients/entity-schemas";
import { toFiscalDocumentKind } from "@/features/documents/fiscal-document";
import {
  addDays,
  formatDatePtBr,
  isoDateInTimeZone,
  isoDateOfInstant,
} from "@/features/mvp/format";
import {
  appendIdInFilter,
  isPageBeyondEnd,
  textSearchParts,
  uuidParameter,
} from "@/features/search/list-query";
import { findRelatedRecords } from "@/features/search/related-records";
import { preloadAttentionItems } from "@/features/alerts/attention";
import { paidSinceForMonth, summarizeDue } from "@/features/mvp/due-summary";
import { expenseCategoryLabel } from "@/features/mvp/expense-categories";
import { loadExpenseCategoryOptions } from "@/features/mvp/load-expense-categories";
import { parseListPeriod, periodInstants } from "@/features/search/list-period";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { ExpenseForm } from "./expense-form";
import { ExpenseRow, expenseColumnLabels, expenseColumns } from "./expense-row";

export const metadata: Metadata = { title: "Despesas" };
const pageSize = 40;
const pendingLimit = 200;
const paidLimit = 100;

const stateFilters = [
  ["all", "Todas"],
  ["pending", "Pendentes"],
  ["paid", "Pagas"],
] as const;

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{
    action?: string;
    clientId?: string;
    due?: string;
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
  const state = ["pending", "paid"].includes(parameters.state ?? "") ? parameters.state! : "all";
  // `due=next7` é o destino do card "Despesas nos próximos 7 dias" do dashboard: mesmo
  // recorte que a RPC do painel conta, para o número e a lista nunca se contradizerem.
  // `due=overdue` é o mesmo recorte de "Vencidas" em Cobranças: pendente com vencimento passado.
  const dueWindow =
    parameters.due === "next7" ? "next7" : parameters.due === "overdue" ? "overdue" : "all";
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const nextWeek = addDays(today, 7);
  const filteredClientId = uuidParameter(parameters.clientId);
  const filteredEntityId = uuidParameter(parameters.entity);
  const page = Math.max(1, Number.parseInt(parameters.page ?? "1", 10) || 1);
  const firstRow = (page - 1) * pageSize;
  // Recorte de datas: a pagar pelo vencimento, paga pelo dia do pagamento no fuso do workspace.
  const period = parseListPeriod(parameters.from, parameters.to);
  const instants = period ? periodInstants(period, context.workspaceTimezone) : null;

  // A busca por cliente/empresa olha também os arquivados; as listas abaixo são dos seletores.
  const relatedRequest = findRelatedRecords(context.supabase, context.workspaceId, query);
  // Totais do topo: todas as pendentes e as pagas do mês, sem o corte da lista. Seguem o
  // filtro de cliente/empresa, não a busca de texto.
  const summaryRows = (status: "paid" | "pending") => (from: number, to: number) => {
    let request = context.supabase
      .from("expenses")
      .select("id, amount, due_date, paid_at")
      .eq("workspace_id", context.workspaceId)
      .eq("status", status);
    if (status === "paid") request = request.gte("paid_at", paidSinceForMonth(today));
    if (filteredClientId) request = request.eq("client_id", filteredClientId);
    if (filteredEntityId) request = request.eq("client_entity_id", filteredEntityId);
    return request.order("id").range(from, to);
  };
  // Listas de apoio dos seletores, inteiras: o PostgREST corta cada pedido em 1.000.
  const [{ data: clients }, { data: entityRows }, pendingTotals, paidTotals, categoryOptions] =
    await Promise.all([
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
      fetchAllRows(summaryRows("pending")),
      fetchAllRows(summaryRows("paid")),
      loadExpenseCategoryOptions(context),
    ]);
  const summary =
    pendingTotals.error || paidTotals.error
      ? null
      : summarizeDue(
          pendingTotals.data.map((row) => ({ amount: row.amount, due_date: row.due_date })),
          paidTotals.data.map((row) => ({ amount: row.amount, paid_at: row.paid_at })),
          today,
          context.workspaceTimezone,
        );

  const searchParts = query ? textSearchParts(["description", "category", "notes"], query) : [];
  const related = await relatedRequest;
  appendIdInFilter(searchParts, "client_id", related.clientIds);
  appendIdInFilter(searchParts, "client_entity_id", related.entityIds);

  // Em "Todas", duas consultas de propósito: o que falta pagar sobe pelo vencimento mais
  // próximo (as vencidas ficam no topo) e o que já foi pago desce pelo pagamento mais
  // recente. Uma ordenação só deixava a despesa vencida perdida no meio das pagas.
  const buildRequest = (status: "paid" | "pending" | null, paginated: boolean) => {
    let request = context.supabase
      .from("expenses")
      .select(
        "id, description, notes, category, amount, due_date, status, paid_at, payment_method, expense_type, recurrence_active, recurrence_frequency, recurrence_group_id, clients(name), client_entities(display_name), fiscal_documents(id, kind, created_at, mime_type, size_bytes)",
        { count: "exact" },
      )
      .eq("workspace_id", context.workspaceId)
      .order(status === "paid" ? "paid_at" : "due_date", {
        ascending: status !== "paid",
        nullsFirst: false,
      });
    if (status) request = request.eq("status", status);
    if (filteredClientId) request = request.eq("client_id", filteredClientId);
    if (filteredEntityId) request = request.eq("client_entity_id", filteredEntityId);
    if (searchParts.length) request = request.or(searchParts.join(","));
    if (dueWindow === "next7") {
      request = request.gte("due_date", today).lte("due_date", nextWeek);
    }
    if (dueWindow === "overdue") {
      request = request.lt("due_date", today);
      if (!status) request = request.eq("status", "pending");
    }
    if (period && status === "paid" && instants) {
      if (instants.gte) request = request.gte("paid_at", instants.gte);
      if (instants.lt) request = request.lt("paid_at", instants.lt);
    } else if (period) {
      if (period.start) request = request.gte("due_date", period.start);
      if (period.end) request = request.lte("due_date", period.end);
    }
    return paginated
      ? request.range(firstRow, firstRow + pageSize - 1)
      : request.limit(status === "pending" ? pendingLimit : paidLimit);
  };

  const grouped = state === "all" && dueWindow === "all";
  const {
    data: expenses,
    error,
    count,
    hidden,
  } = await (grouped
    ? Promise.all([buildRequest("pending", false), buildRequest("paid", false)]).then(
        ([open, paid]) => ({
          count: (open.count ?? 0) + (paid.count ?? 0),
          data: [...(open.data ?? []), ...(paid.data ?? [])],
          error: open.error ?? paid.error,
          hidden:
            Math.max(0, (open.count ?? 0) - pendingLimit) +
            Math.max(0, (paid.count ?? 0) - paidLimit),
        }),
      )
    : buildRequest(state === "all" ? null : (state as "paid" | "pending"), true).then((result) => ({
        ...result,
        hidden: 0,
      })));
  const totalPages = grouped ? 1 : Math.max(1, Math.ceil((count ?? 0) / pageSize));
  const expenseHref = (
    targetPage: number,
    targetState = state,
    targetDue = dueWindow,
    keepPeriod = true,
  ) => {
    const next = new URLSearchParams();
    if (keepPeriod && period?.start) next.set("from", period.start);
    if (keepPeriod && period?.end) next.set("to", period.end);
    if (query) next.set("q", query);
    if (targetState !== "all") next.set("state", targetState);
    if (targetDue !== "all") next.set("due", targetDue);
    if (filteredClientId) next.set("clientId", filteredClientId);
    if (filteredEntityId) next.set("entity", filteredEntityId);
    if (targetPage > 1) next.set("page", String(targetPage));
    const suffix = next.toString();
    return `/despesas${suffix ? `?${suffix}` : ""}` as never;
  };
  if (page > 1 && isPageBeyondEnd(error)) redirect(expenseHref(1));

  return (
    <AccountShell
      description="Registre custos pagos ou pendentes. Despesas fixas podem repetir todo mês ao serem quitadas."
      title="Despesas"
    >
      <MvpStatusMessage status={parameters.status} />
      <FocusRecord targetId={parameters.focus ? `expense-${parameters.focus}` : undefined} />
      {summary ? <DueSummaryStrip paidLabel="Pago no mês" summary={summary} /> : null}
      <form className="panel-card mb-4 grid gap-3 p-3! sm:grid-cols-[1fr_auto]" method="get">
        <label className="relative">
          <span className="sr-only">Buscar despesas</span>
          <Icon
            className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            name="search"
          />
          <SearchClearField
            aria-label="Buscar despesas"
            className="min-h-11 w-full rounded-xl pr-4 pl-9 text-sm"
            defaultValue={query}
            placeholder="Descrição, cliente, empresa, categoria..."
          />
        </label>
        {state !== "all" ? <input name="state" type="hidden" value={state} /> : null}
        {dueWindow !== "all" ? <input name="due" type="hidden" value={dueWindow} /> : null}
        {period?.start ? <input name="from" type="hidden" value={period.start} /> : null}
        {period?.end ? <input name="to" type="hidden" value={period.end} /> : null}
        {filteredClientId ? <input name="clientId" type="hidden" value={filteredClientId} /> : null}
        {filteredEntityId ? <input name="entity" type="hidden" value={filteredEntityId} /> : null}
        <button className="button button--primary" type="submit">
          Filtrar
        </button>
        <nav aria-label="Filtrar despesas" className="client-filter-pills sm:col-span-2">
          {stateFilters.map(([value, label]) => (
            // "Vencidas" já é um recorte das pendentes: escolher uma situação sai dele.
            <Link
              aria-current={state === value && dueWindow !== "overdue" ? "page" : undefined}
              href={expenseHref(1, value, dueWindow === "overdue" ? "all" : dueWindow)}
              key={value}
            >
              {label}
            </Link>
          ))}
          <Link
            aria-current={dueWindow === "overdue" ? "page" : undefined}
            href={expenseHref(1, "all", dueWindow === "overdue" ? "all" : "overdue")}
          >
            Vencidas
          </Link>
          <Link
            aria-current={dueWindow === "next7" ? "page" : undefined}
            href={expenseHref(1, state, dueWindow === "next7" ? "all" : "next7")}
          >
            Próximos 7 dias
          </Link>
        </nav>
        <div className="sm:col-span-2">
          <ListPeriodBar
            baseHref={expenseHref(1, state, dueWindow, false)}
            clearHref={expenseHref(1, state, dueWindow, false)}
            note="A pagar pelo vencimento, pagas pelo dia do pagamento."
            period={period}
            today={today}
          />
        </div>
      </form>
      {related.truncated || related.failed ? (
        <SearchTruncatedNote failed={related.failed} query={query} />
      ) : null}
      {dueWindow === "next7" ? (
        <aside className="helper-note mb-4" role="status">
          <Icon className="size-4" name="calendar" />
          <span>
            Mostrando despesas que vencem entre {formatDatePtBr(today)} e {formatDatePtBr(nextWeek)}
            . <Link href="/despesas">Ver todas</Link>
          </span>
        </aside>
      ) : null}
      <FormPanel
        className="mb-5"
        defaultOpen={parameters.action === "new-expense"}
        id="nova-despesa"
        description="Custo fixo ou avulso, pago ou a pagar"
        title="Nova despesa"
        tone="danger"
      >
        <ExpenseForm
          categoryOptions={categoryOptions}
          clients={(clients ?? []).map((client) => ({
            id: client.id,
            name: client.name,
            status: client.commercial_status,
            tradeName: client.trade_name,
          }))}
          entities={(entityRows ?? []).map((entity) => ({
            clientId: entity.client_id,
            id: entity.id,
            name: entity.display_name,
            typeLabel: clientEntityTypeLabel(entity.entity_type),
          }))}
        />
      </FormPanel>
      {hidden ? (
        <aside className="helper-note mb-4" role="status">
          <Icon className="size-4" name="info" />
          <span>
            Esta visão resume as {pendingLimit} pendentes mais próximas e as {paidLimit} pagas mais
            recentes. Para navegar por tudo, use os filtros de{" "}
            <Link href="/despesas?state=pending">pendentes</Link> ou{" "}
            <Link href="/despesas?state=paid">pagas</Link>.
          </span>
        </aside>
      ) : null}
      {error ? (
        <p className="panel-card" role="alert">
          Não foi possível carregar as despesas.
        </p>
      ) : expenses?.length ? (
        <RecordList columns={expenseColumns} head={expenseColumnLabels}>
          {expenses.map((expense, index) => (
            <Fragment key={expense.id}>
              {/* A primeira paga depois das pendentes marca a fronteira entre "a pagar" e "feito". */}
              {expense.status === "paid" && expenses[index - 1]?.status === "pending" ? (
                <RecordGroup>
                  <Icon className="size-4" name="check" /> Pagas
                </RecordGroup>
              ) : null}
              <ExpenseRow
                categoryOptions={categoryOptions}
                // O alerta leva até a despesa: ela já chega aberta, com os detalhes à vista.
                defaultOpen={parameters.focus === expense.id}
                expense={{
                  amount: expense.amount,
                  category: expense.category,
                  categoryLabel: expenseCategoryLabel(expense.category),
                  clientName: expense.clients?.name,
                  description: expense.description,
                  documents: (expense.fiscal_documents ?? []).map((document) => ({
                    createdAt: isoDateOfInstant(document.created_at, context.workspaceTimezone),
                    id: document.id,
                    kind: toFiscalDocumentKind(document.kind),
                    mimeType: document.mime_type,
                    sizeBytes: document.size_bytes,
                  })),
                  dueDate: expense.due_date,
                  entityName: expense.client_entities?.display_name,
                  expenseType: expense.expense_type,
                  id: expense.id,
                  monthly:
                    expense.expense_type === "fixed" &&
                    Boolean(expense.recurrence_group_id) &&
                    expense.recurrence_frequency === "monthly",
                  notes: expense.notes,
                  paymentMethod: expense.payment_method,
                  paidAt: expense.paid_at
                    ? isoDateOfInstant(expense.paid_at, context.workspaceTimezone)
                    : null,
                  recurrenceActive: Boolean(expense.recurrence_active),
                  status: expense.status,
                }}
                today={today}
              />
            </Fragment>
          ))}
        </RecordList>
      ) : (
        <section className="empty-state">
          <span className="empty-state__icon">
            <Icon name="wallet" />
          </span>
          <strong>Nenhuma despesa por aqui</strong>
          <p>
            {dueWindow === "next7"
              ? "Nenhuma despesa vence nos próximos 7 dias com os filtros atuais."
              : "Lance custos fixos ou avulsos pelo painel acima. Despesas mensais criam a próxima ocorrência ao serem pagas."}
          </p>
        </section>
      )}
      {totalPages > 1 ? (
        <nav
          aria-label="Paginação de despesas"
          className="mt-6 flex items-center justify-between gap-3 text-sm"
        >
          {page > 1 ? <Link href={expenseHref(page - 1)}>Anterior</Link> : <span />}
          <span>
            Página {Math.min(page, totalPages)} de {totalPages}
          </span>
          {page < totalPages ? <Link href={expenseHref(page + 1)}>Próxima</Link> : <span />}
        </nav>
      ) : null}
    </AccountShell>
  );
}
