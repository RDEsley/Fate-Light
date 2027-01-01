import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AccountShell } from "@/app/_components/account-shell";
import { MvpStatusMessage } from "@/app/_components/mvp-status-message";
import { SubmitButton } from "@/app/_components/submit-button";
import { TrendChart } from "@/app/dashboard/trend-chart";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormPanel } from "@/components/ui/form-panel";
import { Icon } from "@/components/ui/icon";
import { Money } from "@/components/ui/money";
import { expenseCategoryLabel } from "@/features/mvp/expense-categories";
import {
  formatCurrency,
  formatDatePtBr,
  isoDateInTimeZone,
  isoDateOfInstant,
} from "@/features/mvp/format";
import { identifierSchema } from "@/features/mvp/schemas";
import { productColumns } from "@/features/products/load";
import {
  monthName,
  pendingRevenueMonths,
  productKindLabel,
  productStatusLabel,
  productStatuses,
  summarizeProduct,
} from "@/features/products/product";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";
import { countLabel } from "@/lib/text/count-label";

import { deleteProduct, setProductCosts, setProductStatus, skipProductMonth } from "../actions";
import { ProductForm } from "../product-form";
import { RecordChecklist, type ChecklistItem } from "../record-checklist";
import { RevenueForm } from "../revenue-form";

export const metadata: Metadata = { title: "Produto próprio" };

/** Despesas oferecidas para vincular: as mais recentes; as antigas se acham pela lista. */
const linkableLimit = 60;

const shortMonth = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ productId: string }>;
  searchParams: Promise<{
    action?: string;
    mes?: string;
    separar?: string;
    status?: string;
    undo?: string;
  }>;
}) {
  const [{ productId }, parameters, context] = await Promise.all([
    params,
    searchParams,
    requireWorkspaceContext(),
  ]);
  const id = identifierSchema.safeParse(productId);
  if (!id.success) notFound();
  const { supabase, workspaceId, workspaceTimezone } = context;
  const today = isoDateInTimeZone(workspaceTimezone);
  const expenseColumns =
    "id, description, category, amount, company_paid_amount, due_date, paid_at, paid_by_company, status, recurrence_active";

  const [product, charges, expenses, domains, skips, freeExpenses, freeDomains] = await Promise.all(
    [
      supabase
        .from("own_products")
        .select(productColumns)
        .eq("workspace_id", workspaceId)
        .eq("id", id.data)
        .maybeSingle(),
      fetchAllRows((from, to) =>
        supabase
          .from("charges")
          .select(
            "id, description, product_month, paid_at, payment_method, gross_total, company_revenue, additional_fee, additional_fee_is_revenue",
          )
          .eq("workspace_id", workspaceId)
          .eq("product_id", id.data)
          .order("id")
          .range(from, to),
      ),
      fetchAllRows((from, to) =>
        supabase
          .from("expenses")
          .select(expenseColumns)
          .eq("workspace_id", workspaceId)
          .eq("product_id", id.data)
          .order("id")
          .range(from, to),
      ),
      supabase
        .from("domains")
        .select("id, domain, expires_on")
        .eq("workspace_id", workspaceId)
        .eq("product_id", id.data)
        .order("domain"),
      supabase
        .from("own_product_skips")
        .select("month")
        .eq("workspace_id", workspaceId)
        .eq("product_id", id.data),
      supabase
        .from("expenses")
        .select("id, description, category, amount, due_date, status")
        .eq("workspace_id", workspaceId)
        .is("product_id", null)
        .order("due_date", { ascending: false })
        .limit(linkableLimit),
      supabase
        .from("domains")
        .select("id, domain, expires_on")
        .eq("workspace_id", workspaceId)
        .is("product_id", null)
        .eq("status", "active")
        .order("domain")
        .limit(linkableLimit),
    ],
  );
  if (product.error || charges.error || expenses.error) {
    throw new Error("Não foi possível carregar o produto.");
  }
  if (!product.data) notFound();

  const item = product.data;
  const summary = summarizeProduct(
    charges.data,
    expenses.data,
    today,
    workspaceTimezone,
    new Set((skips.data ?? []).map((skip) => skip.month)),
  );
  const settled = new Set([
    ...charges.data.flatMap((charge) => (charge.product_month ? [charge.product_month] : [])),
    ...(skips.data ?? []).map((skip) => skip.month),
  ]);
  const pending = pendingRevenueMonths(item, settled, today, workspaceTimezone);
  const wantedMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(parameters.mes ?? "")
    ? parameters.mes
    : undefined;
  const receipts = [...charges.data].sort((left, right) =>
    (left.paid_at ?? "") < (right.paid_at ?? "") ? 1 : -1,
  );
  const domainItem = (domain: { domain: string; expires_on: string; id: string }) => ({
    amount: null,
    field: "domainId" as const,
    id: domain.id,
    note: `Domínio · vence em ${formatDatePtBr(domain.expires_on)}`,
    title: domain.domain,
  });
  const expenseItem = (expense: {
    amount: number;
    category: string;
    description: string;
    due_date: string;
    id: string;
    status: string;
  }) => ({
    amount: expense.amount,
    field: "expenseId" as const,
    id: expense.id,
    note: `${expenseCategoryLabel(expense.category)} · ${formatDatePtBr(expense.due_date)} · ${expense.status === "paid" ? "paga" : "a pagar"}`,
    title: expense.description,
  });
  const linked: ChecklistItem[] = [
    ...(domains.data ?? []).map(domainItem),
    ...[...expenses.data]
      .sort((left, right) => (left.due_date < right.due_date ? 1 : -1))
      .map(expenseItem),
  ];
  const linkable: ChecklistItem[] = [
    ...(freeDomains.data ?? []).map(domainItem),
    ...(freeExpenses.data ?? []).map(expenseItem),
  ];

  return (
    <AccountShell
      actions={
        <Link className="button button--secondary" href={"/produtos" as Route}>
          <Icon className="size-4" name="arrow-left" /> Produtos
        </Link>
      }
      description={[
        productKindLabel(item.kind),
        item.payer ? `pago por ${item.payer}` : null,
        item.payment_day ? `costuma pagar no dia ${item.payment_day}` : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      title={item.name}
    >
      <MvpStatusMessage
        action={
          parameters.separar
            ? {
                href: `/financeiro/organizar?valor=${encodeURIComponent(parameters.separar)}`,
                label: "Separar este dinheiro",
              }
            : undefined
        }
        status={parameters.status}
      />

      <div className="product-toolbar">
        <span className="product-status" data-status={item.status}>
          {productStatusLabel(item.status)}
        </span>
        {item.url ? (
          <a className="service-action" href={item.url} rel="noopener noreferrer" target="_blank">
            <Icon className="size-4" name="link" /> Abrir o link
          </a>
        ) : null}
        {productStatuses
          .filter(({ value }) => value !== item.status)
          .map(({ value }) => (
            <form action={setProductStatus} key={value}>
              <input name="id" type="hidden" value={item.id} />
              <input name="productStatus" type="hidden" value={value} />
              <button className="service-action" type="submit">
                {value === "active" ? "Reativar" : value === "paused" ? "Pausar" : "Encerrar"}
              </button>
            </form>
          ))}
      </div>

      {pending.map(({ dueOn, month }) => (
        <div className="helper-note repetition-note mb-3" key={month}>
          <Icon className="size-4" name="bell" />
          <p>
            <strong>Falta registrar a receita de {monthName(month)}.</strong> Ela era esperada em{" "}
            {formatDatePtBr(dueOn)}.
          </p>
          <div className="repetition-note__actions">
            <Link
              className="button button--secondary button--small"
              href={`/produtos/${item.id}?mes=${month.slice(0, 7)}#registrar` as Route}
            >
              Registrar
            </Link>
            <form action={skipProductMonth}>
              <input name="id" type="hidden" value={item.id} />
              <input name="month" type="hidden" value={month.slice(0, 7)} />
              <button className="service-action" type="submit">
                Este mês não teve receita
              </button>
            </form>
          </div>
        </div>
      ))}

      {item.status === "ended" ? null : (
        <FormPanel
          className="mb-4"
          defaultOpen={Boolean(wantedMonth) || !charges.data.length}
          description="Informe o valor que caiu; ele já entra como pago"
          icon="receipt"
          id="registrar"
          key={wantedMonth ?? "receipt"}
          title="Registrar recebimento"
        >
          <RevenueForm
            month={wantedMonth}
            productId={item.id}
            products={[{ id: item.id, name: item.name }]}
            today={today}
          />
        </FormPanel>
      )}

      <dl className="product-numbers">
        <div>
          <dt>Receita</dt>
          <dd className="text-positive" data-financial-value>
            {formatCurrency(summary.totalRevenueCents / 100)}
          </dd>
        </div>
        <div>
          <dt>Custos pagos</dt>
          <dd className="text-negative" data-financial-value>
            {formatCurrency(summary.totalCostCents / 100)}
          </dd>
        </div>
        <div>
          <dt>Resultado</dt>
          <dd
            className={summary.resultCents < 0 ? "text-negative" : "text-positive"}
            data-financial-value
          >
            {formatCurrency(summary.resultCents / 100)}
          </dd>
        </div>
        <div>
          <dt>
            {summary.averageMonths
              ? `Média de ${countLabel(summary.averageMonths, "mês", "meses")}`
              : "Média mensal"}
          </dt>
          <dd data-financial-value>
            {summary.averageCents === null
              ? "Sem mês fechado"
              : formatCurrency(summary.averageCents / 100)}
          </dd>
        </div>
        {summary.best ? (
          <div>
            <dt>Melhor mês</dt>
            <dd>
              <span data-financial-value>{formatCurrency(summary.best.revenueCents / 100)}</span>
              <small>{capitalize(monthName(summary.best.month))}</small>
            </dd>
          </div>
        ) : null}
        {summary.worst ? (
          <div>
            <dt>Pior mês</dt>
            <dd>
              <span data-financial-value>{formatCurrency(summary.worst.revenueCents / 100)}</span>
              <small>{capitalize(monthName(summary.worst.month))}</small>
            </dd>
          </div>
        ) : null}
      </dl>

      <TrendChart
        description="Receita pelo mês de referência e custos pagos do produto."
        points={summary.months.map((month) => ({
          end: month.month,
          expensesCents: month.costCents,
          label: shortMonth.format(new Date(`${month.month}T00:00:00.000Z`)).replace(".", ""),
          longLabel: capitalize(monthName(month.month)),
          revenueCents: month.revenueCents,
          start: month.month,
        }))}
      />

      <section aria-labelledby="receipts-title" className="panel-card mt-4">
        <h2 className="text-lg font-black" id="receipts-title">
          Recebimentos
        </h2>
        {receipts.length ? (
          <ul className="product-receipts">
            {receipts.map((charge) => (
              <li key={charge.id}>
                <Link href={`/cobrancas?focus=${charge.id}` as Route}>
                  <strong>
                    {charge.product_month
                      ? capitalize(monthName(charge.product_month))
                      : charge.description}
                  </strong>
                  <small>
                    {charge.paid_at
                      ? `Recebido em ${formatDatePtBr(isoDateOfInstant(charge.paid_at, workspaceTimezone))}`
                      : ""}
                    {charge.payment_method ? ` · ${charge.payment_method}` : ""}
                  </small>
                </Link>
                <Money value={charge.gross_total} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted mt-3 text-sm">Nenhum recebimento registrado ainda.</p>
        )}
        {receipts.length ? (
          <p className="text-muted mt-3 text-xs">
            Abra um recebimento em Cobranças para anexar o comprovante, corrigir a data ou excluir.
          </p>
        ) : null}
      </section>

      <section aria-labelledby="costs-title" className="panel-card mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-black" id="costs-title">
            Custos e domínios
          </h2>
          <Link
            className="button button--secondary button--small"
            href={`/despesas?action=new-expense&product=${item.id}#nova-despesa` as Route}
          >
            <Icon className="size-4" name="plus" /> Nova despesa
          </Link>
        </div>
        {linked.length ? (
          <form action={setProductCosts} className="mt-3">
            <input name="id" type="hidden" value={item.id} />
            <input name="mode" type="hidden" value="unlink" />
            <RecordChecklist items={linked} label="Custos e domínios do produto">
              <SubmitButton
                className="button--secondary button--small"
                idleLabel="Tirar do produto"
              />
            </RecordChecklist>
          </form>
        ) : (
          <p className="text-muted mt-3 text-sm">
            Vincule o que este produto custa para saber quanto ele rende de verdade.
          </p>
        )}
      </section>

      {linkable.length ? (
        <FormPanel
          className="mt-4"
          description="Despesas recentes e domínios que ainda não são de nenhum produto"
          icon="link"
          id="vincular"
          title="Vincular despesas e domínios"
        >
          <form action={setProductCosts}>
            <input name="id" type="hidden" value={item.id} />
            <RecordChecklist items={linkable} label="Registros para vincular">
              <SubmitButton className="button--small" idleLabel="Vincular ao produto" />
            </RecordChecklist>
          </form>
        </FormPanel>
      ) : null}

      <FormPanel
        className="mt-4"
        description="Nome, tipo, dia de pagamento e observações"
        icon="edit"
        id="editar"
        title="Editar produto"
      >
        <ProductForm
          key={`${item.name}-${item.kind}-${item.payment_day}-${item.url}-${item.payer}-${item.started_on}-${item.notes}`}
          product={{
            id: item.id,
            kind: item.kind,
            name: item.name,
            notes: item.notes,
            payer: item.payer,
            paymentDay: item.payment_day,
            startedOn: item.started_on,
            url: item.url,
          }}
        />
        <div className="product-danger">
          <Link className="service-action" href={`/produtos/${item.id}/mover` as Route}>
            <Icon className="size-4" name="swap" /> Trazer lançamentos de um cliente
          </Link>
          {charges.data.length ? null : (
            <form action={deleteProduct}>
              <input name="id" type="hidden" value={item.id} />
              <ConfirmDialog
                className="service-action service-action--danger"
                confirmLabel="Excluir produto"
                confirmation="As despesas e os domínios vinculados continuam no sistema, sem o produto."
                icon="trash"
                label="Excluir produto"
                title={item.name}
                triggerIcon="trash"
              />
            </form>
          )}
        </div>
      </FormPanel>
    </AccountShell>
  );
}
