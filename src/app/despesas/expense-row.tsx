import type { Route } from "next";
import Link from "next/link";

import type { ExpenseCategoryOption } from "@/features/mvp/expense-categories";
import {
  deleteOperationalRecord,
  deletePaidFinancialRecord,
  setExpensePaidByCompany,
  stopExpenseRecurrence,
} from "@/app/_actions/mvp";
import { Icon } from "@/components/ui/icon";
import { Money } from "@/components/ui/money";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { ClientEntityOption, ClientOption } from "@/components/ui/form-controls";
import {
  FiscalDocumentPanel,
  type FiscalDocumentItem,
} from "@/components/ui/fiscal-document-panel";
import { RecordCell, RecordRow } from "@/components/ui/record-row";
import { expenseScopeLabel } from "@/features/mvp/expense-scope";
import { daysBetween, formatCurrency, formatDatePtBr } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";
import { outsideSourceLabel, type OutsideSource } from "@/features/mvp/payment-source";

import { PaymentDateCorrection } from "@/app/cobrancas/payment-date-correction";
import { joinNames } from "@/lib/text/join-names";

import { EditExpenseButton } from "./edit-expense-button";
import { SettleExpenseButton } from "./settle-expense-button";

/** Colunas da lista de despesas em tela larga; a lista e as linhas usam a mesma medida. */
export const expenseColumns = "minmax(0, 1fr) 7.5rem 5.5rem 6.25rem 8rem 5.5rem 1rem";
export const expenseColumnLabels = ["Despesa", "Vencimento", "Tipo", "Situação", "Valor", "", ""];

export type ExpenseRowData = {
  billingDay?: number | null;
  clientEntityId?: string | null;
  clientId?: string | null;
  recurrenceFrequency?: string | null;
  /** Domínio que a despesa renova; `pending` enquanto ele segue com o vencimento antigo. */
  renewal?: { domain: string; domainId: string; pending: boolean } | null;
  amount: number | string;
  /** Débito automático: o agendador dá a baixa no vencimento. */
  autoPay: boolean;
  category: string;
  categoryLabel: string;
  clientName?: string | null;
  /** Produto próprio que tem este custo (ADR-0043). */
  productName?: string | null;
  description: string;
  documents?: FiscalDocumentItem[];
  dueDate: string;
  entityName?: string | null;
  expenseScope: string;
  expenseType: string;
  id: string;
  /** "Mensal", "Anual"…: a despesa faz parte de uma série; `null` quando é avulsa. */
  recurrenceLabel?: string | null;
  notes?: string | null;
  paidAt?: string | null;
  /** Saiu da conta da empresa: entra em despesas pagas e no resultado (ADR-0037). */
  paidByCompany?: boolean;
  /** Pagamento dividido: parte que saiu da conta da empresa (ADR-0041). */
  companyPaidAmount?: number | string | null;
  /** Origem do que foi pago por fora e quem pagou ou emprestou. */
  outsideSource?: string | null;
  outsidePayer?: string | null;
  paymentMethod?: string | null;
  recurrenceActive: boolean;
  reimbursedBy?: string | null;
  status: string;
};

/**
 * Uma despesa em uma linha, no mesmo formato das cobranças: pagar fica a um clique (com
 * confirmação, porque numa série o pagamento já agenda a próxima) e o resto mora
 * nos detalhes.
 */
export function ExpenseRow({
  categoryOptions,
  clients,
  defaultOpen = false,
  entities,
  expense,
  returnTo = "/despesas",
  today,
}: {
  categoryOptions: ExpenseCategoryOption[];
  clients?: ClientOption[];
  defaultOpen?: boolean;
  entities?: ClientEntityOption[];
  expense: ExpenseRowData;
  /** Lista com os filtros atuais: depois da ação o usuário volta exatamente para ela. */
  returnTo?: string;
  today: string;
}) {
  const paid = expense.status === "paid";
  const overdue = !paid && expense.dueDate < today;
  const lateDays = overdue ? daysBetween(expense.dueDate, today) : 0;
  const companyScope = expense.expenseScope === "company";
  // A marca da série; a baixa pode ter respondido diferente nesta ocorrência (ADR-0041).
  const paidByCompany = expense.paidByCompany ?? true;
  const paidFromLabel = describePaidFrom(expense);
  const scopeLabel = expenseScopeLabel(expense.expenseScope, expense.reimbursedBy);
  const owner = joinNames(
    [
      companyScope ? null : scopeLabel,
      expense.companyPaidAmount ? "Pagamento dividido" : paidByCompany ? null : "Pago por fora",
      expense.autoPay && !paid ? "Débito automático" : null,
      expense.categoryLabel,
      expense.clientName,
      expense.entityName,
      expense.productName,
    ],
    expense.description,
  );
  const recurrence = expense.recurrenceLabel ?? null;
  const seriesRunning = Boolean(recurrence) && expense.recurrenceActive;

  return (
    <RecordRow
      amount={formatCurrency(expense.amount)}
      amountIsMoney
      cells={
        <>
          <RecordCell
            label="Vencimento"
            note={lateDays > 0 ? `há ${lateDays} ${lateDays === 1 ? "dia" : "dias"}` : undefined}
          >
            {formatDatePtBr(expense.dueDate)}
          </RecordCell>
          <RecordCell label="Tipo">{recurrence ?? "Avulsa"}</RecordCell>
        </>
      }
      defaultOpen={defaultOpen}
      id={`expense-${expense.id}`}
      quickAction={
        paid ? null : (
          <SettleExpenseButton
            amount={expense.amount}
            amountLabel={formatCurrency(expense.amount)}
            description={expense.description}
            expenseId={expense.id}
            paidByCompany={expense.paidByCompany !== false}
            recurring={seriesRunning}
            returnTo={returnTo}
          />
        )
      }
      status={
        <span
          className={`charge-status charge-status--${paid ? "paid" : overdue ? "overdue" : "pending"}`}
        >
          <Icon
            className="size-3.5"
            name={paid ? "check-circle" : overdue ? "alert-circle" : "calendar"}
          />
          {paid ? "Paga" : overdue ? "Vencida" : "Pendente"}
        </span>
      }
      subtitle={owner}
      title={expense.description}
      tone={paid ? "positive" : overdue ? "danger" : "warning"}
    >
      <dl className="record-facts">
        <div>
          <dt>Valor</dt>
          <dd className="font-black">
            <Money value={expense.amount} />
          </dd>
        </div>
        <div>
          <dt>Natureza</dt>
          <dd>{expense.expenseType === "fixed" ? "Fixa" : "Variável"}</dd>
        </div>
        <div>
          <dt>Recorrência</dt>
          <dd>
            {recurrence
              ? `${recurrence} · ${expense.recurrenceActive ? "série ativa" : "série encerrada"}`
              : "Não se repete"}
          </dd>
        </div>
        <div>
          <dt>De quem é</dt>
          <dd>{scopeLabel}</dd>
        </div>
        <div>
          <dt>Saiu de</dt>
          <dd>{paidFromLabel}</dd>
        </div>
        {paid ? null : (
          <div>
            <dt>Pagamento automático</dt>
            <dd>{expense.autoPay ? "No vencimento" : "Não"}</dd>
          </div>
        )}
        {paid ? (
          <div>
            <dt>Pagamento</dt>
            <dd>
              {expense.paidAt ? formatDatePtBr(expense.paidAt) : "Registrado"}
              {expense.paymentMethod ? ` · ${expense.paymentMethod}` : ""}
            </dd>
          </div>
        ) : null}
      </dl>
      {expense.notes ? <p className="service-note">{expense.notes}</p> : null}

      {expense.renewal ? (
        <p className="helper-note" role="note">
          <Icon className="size-4" name="globe" />
          <span>
            Renovação de <strong>{expense.renewal.domain}</strong>.{" "}
            {paid && expense.renewal.pending ? (
              <>
                Falta atualizar o vencimento:{" "}
                <Link href={`/dominios?focus=${expense.renewal.domainId}` as Route}>
                  Registrar renovação
                </Link>
              </>
            ) : (
              <Link href={`/dominios?focus=${expense.renewal.domainId}` as Route}>Ver domínio</Link>
            )}
          </span>
        </p>
      ) : null}

      {paid && expense.paidAt ? (
        <PaymentDateCorrection
          paidOn={expense.paidAt}
          record="expense"
          recordId={expense.id}
          returnTo={returnTo}
        />
      ) : null}

      {paid ? (
        <FiscalDocumentPanel
          documents={expense.documents ?? []}
          entityId={expense.id}
          entityType="expense"
          returnTo={returnTo}
        />
      ) : null}

      <div className="record-actions">
        {paid ? null : (
          <EditExpenseButton
            categoryOptions={categoryOptions}
            clients={clients}
            entities={entities}
            expense={{
              amount: expense.amount,
              autoPay: expense.autoPay,
              billingDay: expense.billingDay,
              category: expense.category,
              clientEntityId: expense.clientEntityId,
              clientId: expense.clientId,
              clientName: expense.clientName,
              description: expense.description,
              dueDate: expense.dueDate,
              expenseScope: expense.expenseScope,
              id: expense.id,
              recurrenceFrequency: expense.recurrenceFrequency,
              recurring: seriesRunning,
              notes: expense.notes,
              paidByCompany,
              reimbursedBy: expense.reimbursedBy,
            }}
            returnTo={returnTo}
          />
        )}
        {companyScope ? null : (
          <form action={setExpensePaidByCompany}>
            <input name="id" type="hidden" value={expense.id} />
            <input name="returnTo" type="hidden" value={returnTo} />
            {paidByCompany ? null : <input name="value" type="hidden" value="on" />}
            {/* Interruptor: o mesmo rótulo nos dois estados e o estado em aria-pressed. */}
            <button
              aria-pressed={paidByCompany}
              className="service-action service-action--toggle"
              title={
                paidByCompany
                  ? "Desligar: a série passa a contar como paga por fora, fora do resultado"
                  : "Ligar: a série entra nas despesas pagas e no resultado do painel"
              }
              type="submit"
            >
              <Icon name={paidByCompany ? "check" : "building"} />
              Saiu da conta da empresa
            </button>
          </form>
        )}
        {seriesRunning ? (
          <form action={stopExpenseRecurrence}>
            <input name="id" type="hidden" value={expense.id} />
            <input name="returnTo" type="hidden" value={returnTo} />
            <ConfirmDialog
              className="service-action"
              confirmLabel="Parar recorrência"
              confirmation="As próximas ocorrências deixam de ser criadas automaticamente. O histórico já lançado permanece."
              icon="pause"
              label="Parar repetição"
              title={expense.description}
              tone="default"
              triggerIcon="pause"
            />
          </form>
        ) : null}
        {paid ? (
          <form action={deletePaidFinancialRecord}>
            <input name="id" type="hidden" value={expense.id} />
            <input name="recordType" type="hidden" value="expense" />
            <input name="returnTo" type="hidden" value={returnTo} />
            <ConfirmDialog
              className="service-action service-action--danger"
              confirmLabel="Excluir despesa paga"
              confirmation="O valor sai da visão geral e do histórico. Notas fiscais anexadas são removidas. Esta ação é irreversível."
              holdSeconds={3}
              icon="trash"
              label="Excluir paga"
              title={expense.description}
              triggerIcon="trash"
            />
          </form>
        ) : (
          <form action={deleteOperationalRecord}>
            <input name="clientId" type="hidden" value="" />
            <input name="id" type="hidden" value={expense.id} />
            <input name="recordType" type="hidden" value="expense" />
            <input name="returnTo" type="hidden" value={returnTo} />
            <ConfirmDialog
              className="service-action service-action--danger"
              confirmLabel="Excluir despesa"
              confirmation={
                seriesRunning
                  ? "Esta ocorrência some e a repetição para. O histórico já pago permanece."
                  : "A despesa ainda não paga some do sistema sem deixar registro."
              }
              icon="trash"
              label="Excluir"
              title={expense.description}
              triggerIcon="trash"
            />
          </form>
        )}
      </div>
    </RecordRow>
  );
}

/** "Saiu de" nos detalhes: conta da empresa, por fora (com a origem) ou a divisão das duas. */
export function describePaidFrom(
  expense: Pick<
    ExpenseRowData,
    "amount" | "companyPaidAmount" | "outsidePayer" | "outsideSource" | "paidByCompany"
  >,
) {
  const label = expense.outsideSource
    ? (outsideSourceLabel[expense.outsideSource as OutsideSource] ?? "Por fora")
    : null;
  // O nome de quem pagou mantém a grafia; só o rótulo vira minúscula dentro da frase.
  const joinPayer = (text: string) =>
    expense.outsidePayer
      ? `${text} ${expense.outsideSource === "third_party" ? "·" : "de"} ${expense.outsidePayer}`
      : text;
  const origin = label ? joinPayer(label) : null;
  const companyCents = persistedToCents(expense.companyPaidAmount ?? null);
  if (companyCents) {
    const outsideCents = Math.max(0, (persistedToCents(expense.amount) ?? 0) - companyCents);
    const detail = label ? ` (${joinPayer(label.toLowerCase())})` : "";
    return `${formatCurrency(companyCents / 100)} da conta da empresa e ${formatCurrency(outsideCents / 100)} por fora${detail}`;
  }
  if (expense.paidByCompany ?? true) return "Conta da empresa";
  return origin ? `Fora da conta da empresa · ${origin}` : "Fora da conta da empresa";
}
