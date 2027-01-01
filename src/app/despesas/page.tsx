import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountShell } from "@/app/_components/account-shell";
import { ListPeriodBar, ListPeriodNote, ListPeriodPills } from "@/app/_components/list-period-bar";
import { SearchTruncatedNote } from "@/app/_components/search-truncated-note";
import { MvpStatusMessage } from "@/app/_components/mvp-status-message";
import { DueSummaryStrip } from "@/components/ui/due-summary-strip";
import { FocusRecord } from "@/components/ui/focus-record";
import { ListPagination } from "@/components/ui/list-pagination";
import { FormPanel } from "@/components/ui/form-panel";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { RecordList } from "@/components/ui/record-row";
import { CollapsibleRecordGroup } from "@/components/ui/collapsible-record-group";
import { SearchClearField } from "@/components/ui/search-clear-field";
import { clientEntityTypeLabel } from "@/features/clients/entity-schemas";
import { toFiscalDocumentKind } from "@/features/documents/fiscal-document";
import {
  addDays,
  formatDatePtBr,
  isoDateInTimeZone,
  isoDateOfInstant,
} from "@/features/mvp/format";
import { isPageBeyondEnd, uuidParameter } from "@/features/search/list-query";
import { findRelatedRecords } from "@/features/search/related-records";
import { preloadAttentionItems } from "@/features/alerts/attention";
import { summarizeDue } from "@/features/mvp/due-summary";
import { expenseCategoryLabel } from "@/features/mvp/expense-categories";
import { expenseRecurrenceShortLabel } from "@/features/mvp/expense-recurrence";
import { parseExpenseScope } from "@/features/mvp/expense-scope";
import {
  type ExpenseListFilters,
  expenseListRequest,
  expenseTotalsRequest,
  expenseSearchFilter,
  parseExpenseDueWindow,
  parseExpenseState,
  unfiltered,
} from "@/features/mvp/expense-list-request";
import { loadExpenseCategoryOptions } from "@/features/mvp/load-expense-categories";
import {
  currentMonthPeriod,
  periodInstants,
  resolveListPeriod,
  writeListPeriod,
  type ListPeriod,
} from "@/features/search/list-period";
import {
  defaultPageSize,
  pageOfGroups,
  parsePage,
  parsePageSize,
} from "@/features/search/pagination";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { ExportMenu } from "@/components/ui/export-menu";
import { exportOptions } from "@/features/export/options";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { ExpenseForm } from "./expense-form";
import { loadExpensePrefill, loadRepetitionSuggestions } from "./prefill";
import { RepetitionSuggestions } from "./repetition-suggestions";
import { ExpenseRow, expenseColumnLabels, expenseColumns } from "./expense-row";

export const metadata: Metadata = { title: "Despesas" };

const scopeFilters = [
  ["all", "Toda natureza"],
  ["company", "Empresa"],
  ["personal", "Pessoal"],
  ["third_party", "Repasses"],
] as const;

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
    /** Domínio cuja renovação a despesa nova vai pagar. */
    domain?: string;
    due?: string;
    entity?: string;
    focus?: string;
    from?: string;
    page?: string;
    per?: string;
    /** `all` é "Tudo"; `month`, o mês atual. Datas escolhidas vão em `from` e `to`. */
    period?: string;
    q?: string;
    /** Produto próprio a que a despesa nova vai pertencer. */
    product?: string;
    /** Despesa avulsa que se repete, de onde sai a nova recorrente. */
    repeat?: string;
    scope?: string;
    state?: string;
    status?: string;
    to?: string;
  }>;
}) {
  const [parameters, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  preloadAttentionItems(context);
  const query = parameters.q?.trim().slice(0, 80) ?? "";
  const state = parseExpenseState(parameters.state);
  const dueWindow = parseExpenseDueWindow(parameters.due);
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const nextWeek = addDays(today, 7);
  const filteredClientId = uuidParameter(parameters.clientId);
  const filteredEntityId = uuidParameter(parameters.entity);
  const scope = parseExpenseScope(parameters.scope);
  const page = parsePage(parameters.page);
  const pageSize = parsePageSize(parameters.per);
  // Recorte de datas: a pagar pelo vencimento, paga pelo dia do pagamento no fuso do workspace.
  const narrowed = Boolean(
    query ||
    state !== "all" ||
    dueWindow !== "all" ||
    scope !== "all" ||
    filteredClientId ||
    filteredEntityId,
  );
  const period = resolveListPeriod(parameters, { narrowed, today });

  // A busca por cliente/empresa olha também os arquivados; as listas abaixo são dos seletores.
  const related = await findRelatedRecords(context.supabase, context.workspaceId, query);
  const filters: ExpenseListFilters = {
    clientId: filteredClientId,
    dueWindow,
    entityId: filteredEntityId,
    instants: period ? periodInstants(period, context.workspaceTimezone) : null,
    nextWeek,
    period,
    scope,
    search: expenseSearchFilter(query, related),
    today,
  };
  const totals = (status: "paid" | "pending") =>
    fetchAllRows((from, to) => expenseTotalsRequest(context, filters, status).range(from, to));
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
      totals("pending"),
      totals("paid"),
      loadExpenseCategoryOptions(context),
    ]);
  const summary =
    pendingTotals.error || paidTotals.error
      ? null
      : summarizeDue(
          pendingTotals.data.map((row) => ({ amount: row.amount, due_date: row.due_date })),
          paidTotals.data.map((row) => ({ amount: row.amount })),
          today,
        );

  // Em "Todas", duas consultas de propósito: o que falta pagar sobe pelo vencimento mais
  // próximo (as vencidas ficam no topo) e o que já foi pago desce pelo pagamento mais
  // recente. Uma ordenação só deixava a despesa vencida perdida no meio das pagas.
  const range = (status: "paid" | "pending" | null) => (from: number, to: number) =>
    expenseListRequest(context, filters, status).range(from, to);
  const firstRow = (page - 1) * pageSize;
  const listRequest =
    state === "all" && dueWindow === "all"
      ? pageOfGroups({ first: range("pending"), page, rest: [range("paid")], size: pageSize })
      : range(state === "all" ? null : state)(firstRow, firstRow + pageSize - 1);
  // Registro aberto por um alerta ou depois de salvar: se cair fora da página, vai ao topo.
  const focusId = uuidParameter(parameters.focus);
  const [expensesPage, focused] = await Promise.all([
    listRequest,
    focusId
      ? expenseListRequest(context, { ...filters, ...unfiltered }, null).eq("id", focusId)
      : null,
  ]);
  const { count, data: rows, error } = expensesPage;
  const [, paidTotal = 0] = "counts" in expensesPage ? expensesPage.counts : [];
  const pinned = focused?.data?.filter((row) => !rows?.some((other) => other.id === row.id)) ?? [];
  const expenses = [...pinned, ...(rows ?? [])];
  const total = count ?? 0;
  const [prefill, suggestions] = await Promise.all([
    parameters.action === "new-expense"
      ? loadExpensePrefill(
          context,
          { domain: parameters.domain, product: parameters.product, repeat: parameters.repeat },
          today,
        )
      : null,
    loadRepetitionSuggestions(context, today),
  ]);
  // A renovação deste vencimento já tem despesa: abrir a que existe em vez de criar outra.
  if (prefill?.existingId) redirect(`/despesas?focus=${prefill.existingId}` as never);
  const clientOptions = (clients ?? []).map((client) => ({
    id: client.id,
    name: client.name,
    status: client.commercial_status,
    tradeName: client.trade_name,
  }));
  const entityOptions = (entityRows ?? []).map((entity) => ({
    clientId: entity.client_id,
    id: entity.id,
    name: entity.display_name,
    typeLabel: clientEntityTypeLabel(entity.entity_type),
  }));
  const expenseSearch = (
    targetPage: number,
    targetState = state,
    targetDue = dueWindow,
    // `default` não grava nada: a lista volta ao período com que abriria sozinha.
    targetPeriod: ListPeriod | "default" | null = period,
    targetScope = scope,
    targetSize = pageSize,
  ) => {
    const next = new URLSearchParams();
    if (targetPeriod !== "default") {
      const targetNarrowed = Boolean(
        query ||
        targetState !== "all" ||
        targetDue !== "all" ||
        targetScope !== "all" ||
        filteredClientId ||
        filteredEntityId,
      );
      writeListPeriod(next, targetPeriod, targetNarrowed);
    }
    if (query) next.set("q", query);
    if (targetState !== "all") next.set("state", targetState);
    if (targetDue !== "all") next.set("due", targetDue);
    if (targetScope !== "all") next.set("scope", targetScope);
    if (filteredClientId) next.set("clientId", filteredClientId);
    if (filteredEntityId) next.set("entity", filteredEntityId);
    if (targetSize !== defaultPageSize) next.set("per", String(targetSize));
    if (targetPage > 1) next.set("page", String(targetPage));
    const suffix = next.toString();
    return suffix ? `?${suffix}` : "";
  };
  const expenseHref = (
    targetPage: number,
    targetState = state,
    targetDue = dueWindow,
    targetPeriod: ListPeriod | "default" | null = period,
    targetScope = scope,
  ) =>
    `/despesas${expenseSearch(targetPage, targetState, targetDue, targetPeriod, targetScope)}` as never;
  if (page > 1 && (isPageBeyondEnd(error) || (!error && total <= firstRow))) {
    redirect(expenseHref(1));
  }

  const renderExpense = (expense: (typeof expenses)[number]) => (
    <ExpenseRow
      key={expense.id}
      categoryOptions={categoryOptions}
      clients={clientOptions}
      entities={entityOptions}
      // O alerta leva até a despesa: ela já chega aberta, com os detalhes à vista.
      defaultOpen={parameters.focus === expense.id}
      returnTo={`/despesas${expenseSearch(page)}`}
      expense={{
        amount: expense.amount,
        autoPay: expense.auto_pay,
        billingDay: expense.billing_day,
        category: expense.category,
        categoryLabel: expenseCategoryLabel(expense.category),
        clientEntityId: expense.client_entity_id,
        clientId: expense.client_id,
        clientName: expense.clients?.name,
        productName: expense.own_products?.name,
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
        expenseScope: expense.expense_scope,
        expenseType: expense.expense_type,
        id: expense.id,
        recurrenceLabel:
          expense.expense_type === "fixed"
            ? expenseRecurrenceShortLabel(expense.recurrence_group_id, expense.recurrence_frequency)
            : null,
        notes: expense.notes,
        paymentMethod: expense.payment_method,
        paidAt: expense.paid_at
          ? isoDateOfInstant(expense.paid_at, context.workspaceTimezone)
          : null,
        paidByCompany: expense.paid_by_company,
        companyPaidAmount: expense.company_paid_amount,
        outsidePayer: expense.outside_payer,
        outsideSource: expense.outside_source,
        recurrenceActive: Boolean(expense.recurrence_active),
        recurrenceFrequency: expense.recurrence_frequency,
        renewal:
          expense.domain_id && expense.domains
            ? {
                domain: expense.domains.domain,
                domainId: expense.domain_id,
                pending: expense.domains.expires_on === expense.domain_renewal_on,
              }
            : null,
        reimbursedBy: expense.reimbursed_by,
        status: expense.status,
      }}
      today={today}
    />
  );
  // Pendentes primeiro; as pagas vão para um bloco que dá para recolher.
  const grouped = state === "all" && dueWindow === "all";
  const open = expenses.filter((expense) => !grouped || expense.status === "pending");
  const done = grouped ? expenses.filter((expense) => expense.status !== "pending") : [];
  const customPeriod = period && !period.month ? period : null;
  const filtered = narrowed || Boolean(customPeriod);

  return (
    <AccountShell
      actions={
        <div className="flex flex-wrap gap-2">
          <ExportMenu options={exportOptions("/despesas", expenseSearch(1))} />
          <Link
            className="button button--primary"
            href={"/despesas?action=new-expense#nova-despesa" as Route}
          >
            <Icon className="size-4" name="plus" /> Nova despesa
          </Link>
        </div>
      }
      description="Registre custos pagos ou pendentes. Despesas fixas podem se repetir ao serem quitadas."
      title="Despesas"
    >
      <MvpStatusMessage status={parameters.status} />
      <FocusRecord targetId={parameters.focus ? `expense-${parameters.focus}` : undefined} />
      {summary ? (
        <DueSummaryStrip
          hrefs={{
            overdue: expenseHref(1, "all", "overdue"),
            paid: expenseHref(1, "paid", "all"),
            upcoming: expenseHref(1, "pending", "all"),
          }}
          paidLabel={period?.month ? "Pago no mês" : "Pago"}
          summary={summary}
        />
      ) : null}
      <form className="panel-card list-filters" method="get">
        <div className="list-filters__top">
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
          {scope !== "all" ? <input name="scope" type="hidden" value={scope} /> : null}
          {pageSize !== defaultPageSize ? (
            <input name="per" type="hidden" value={pageSize} />
          ) : null}
          {dueWindow !== "all" ? <input name="due" type="hidden" value={dueWindow} /> : null}
          {customPeriod?.start ? (
            <input name="from" type="hidden" value={customPeriod.start} />
          ) : null}
          {customPeriod?.end ? <input name="to" type="hidden" value={customPeriod.end} /> : null}
          {filteredClientId ? (
            <input name="clientId" type="hidden" value={filteredClientId} />
          ) : null}
          {filteredEntityId ? <input name="entity" type="hidden" value={filteredEntityId} /> : null}
          <ListPeriodBar
            baseHref={expenseHref(1, state, dueWindow, "default")}
            clearHref={expenseHref(1, state, dueWindow, "default")}
            period={period}
            today={today}
          />
          <button className="button button--primary" type="submit">
            Filtrar
          </button>
        </div>
        <div className="list-filters__chips">
          <ListPeriodPills
            allHref={expenseHref(1, state, dueWindow, null)}
            monthHref={expenseHref(1, state, dueWindow, currentMonthPeriod(today))}
            period={period}
          />
          <nav aria-label="Filtrar despesas" className="client-filter-pills">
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
          <span aria-hidden="true" className="list-filters__divider" />
          <nav aria-label="Filtrar por natureza" className="client-filter-pills">
            {scopeFilters.map(([value, label]) => (
              <Link
                aria-current={scope === value ? "page" : undefined}
                href={expenseHref(1, state, dueWindow, period, value)}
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
                  ? "Vence ou foi pago neste mês, mais o que ficou atrasado de antes."
                  : "A pagar pelo vencimento, pagas pelo dia do pagamento."
              }
            />
          ) : null}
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
      {filtered || parameters.action === "new-expense" ? null : (
        <RepetitionSuggestions
          returnTo={`/despesas${expenseSearch(page)}`}
          suggestions={suggestions}
        />
      )}
      {/* Só aparece quando pedido (botão do topo ou atalho do painel): fechado, ele ocupava uma
          faixa inteira entre os filtros e a lista. */}
      {parameters.action === "new-expense" ? (
        <FormPanel
          className="mb-5"
          defaultOpen
          id="nova-despesa"
          description="Custo fixo ou avulso, pago ou a pagar"
          title="Nova despesa"
          tone="danger"
        >
          <ExpenseForm
            categoryOptions={categoryOptions}
            clients={clientOptions}
            defaults={prefill?.defaults}
            entities={entityOptions}
            hiddenFields={
              prefill?.domainId
                ? { domainId: prefill.domainId }
                : prefill?.productId
                  ? { productId: prefill.productId }
                  : undefined
            }
            key={parameters.domain ?? parameters.repeat ?? "new"}
          />
        </FormPanel>
      ) : null}
      {error ? (
        <p className="panel-card" role="alert">
          Não foi possível carregar as despesas.
        </p>
      ) : expenses.length ? (
        <RecordList columns={expenseColumns} head={expenseColumnLabels}>
          {open.map(renderExpense)}
          {done.length ? (
            grouped ? (
              <CollapsibleRecordGroup
                count={Math.max(paidTotal, done.length)}
                forceOpen={done.some((expense) => expense.id === parameters.focus)}
                shown={done.length}
                storageKey="expenses-paid"
                title="Pagas"
              >
                {done.map(renderExpense)}
              </CollapsibleRecordGroup>
            ) : (
              done.map(renderExpense)
            )
          ) : null}
        </RecordList>
      ) : (
        <EmptyState
          action={
            filtered ? (
              <Link className="button button--secondary button--small" href="/despesas">
                Limpar filtros
              </Link>
            ) : period ? (
              <Link
                className="button button--secondary button--small"
                href={expenseHref(1, state, dueWindow, null)}
              >
                Ver tudo
              </Link>
            ) : null
          }
          icon="wallet"
          title={
            filtered
              ? "Nenhuma despesa com esses filtros"
              : period
                ? "Nenhuma despesa neste mês"
                : "Nenhuma despesa por aqui"
          }
        >
          {filtered
            ? "Tente outra busca, outra situação ou outro período."
            : "Lance custos fixos ou avulsos em Nova despesa. As mensais criam a próxima ocorrência ao serem pagas."}
        </EmptyState>
      )}
      <ListPagination
        hrefFor={(targetPage, targetSize) =>
          `/despesas${expenseSearch(targetPage, state, dueWindow, period, scope, targetSize)}`
        }
        label="Paginação de despesas"
        page={page}
        size={pageSize}
        total={total}
      />
    </AccountShell>
  );
}
