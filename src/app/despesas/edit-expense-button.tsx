"use client";

import { useActionState, useState } from "react";

import { updateExpense } from "@/app/_actions/mvp";
import { SubmitButton } from "@/app/_components/submit-button";
import { TextField, ToggleCard } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import {
  ClientCombobox,
  DateField,
  EntitySelect,
  type ClientEntityOption,
  type ClientOption,
} from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { MoneyField } from "@/components/ui/money-field";
import { SelectField } from "@/components/ui/select-field";
import { type ExpenseCategoryOption } from "@/features/mvp/expense-categories";
import { expenseRecurrenceOptions, isExpenseRecurrence } from "@/features/mvp/expense-recurrence";
import { formatDatePtBr } from "@/features/mvp/format";
import { seriesDate } from "@/features/dashboard/forecast";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { ExpenseCategoryField } from "./expense-category-field";
import { AutoPayField, ExpenseScopeFields } from "./expense-ownership-fields";

export type EditableExpense = {
  amount: number | string;
  autoPay: boolean;
  /** Dia original da série, que volta depois de um mês curto. */
  billingDay?: number | null;
  category: string;
  clientEntityId?: string | null;
  clientId?: string | null;
  /** Nomes atuais: cliente ou empresa arquivados não vêm nas listas. */
  clientName?: string | null;
  description: string;
  dueDate: string;
  expenseScope: string;
  id: string;
  recurrenceFrequency?: string | null;
  /** Série ativa: a próxima ocorrência herda valor e dia desta. */
  recurring: boolean;
  notes?: string | null;
  paidByCompany?: boolean;
  reimbursedBy?: string | null;
};

/**
 * Correção de uma despesa ainda não paga, sem sair da lista. Cliente e recorrência também mudam
 * aqui, e valem desta ocorrência em diante: as que já foram pagas continuam como estão.
 */
export function EditExpenseButton({
  categoryOptions,
  clients = [],
  entities = [],
  expense,
  returnTo,
}: {
  categoryOptions: ExpenseCategoryOption[];
  clients?: ClientOption[];
  entities?: ClientEntityOption[];
  expense: EditableExpense;
  returnTo: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        aria-label={`Editar ${expense.description}`}
        className="service-action"
        onClick={() => setOpen(true)}
        type="button"
      >
        <Icon className="size-4" name="edit" /> Editar
      </button>
      <Modal
        description="Corrija os dados, o cliente ou a repetição desta despesa a pagar."
        icon="edit"
        onClose={() => setOpen(false)}
        open={open}
        title={`Editar ${expense.description}`}
      >
        {open ? (
          <EditExpenseForm
            categoryOptions={categoryOptions}
            clients={clients}
            entities={entities}
            expense={expense}
            onCancel={() => setOpen(false)}
            returnTo={returnTo}
          />
        ) : null}
      </Modal>
    </>
  );
}

function EditExpenseForm({
  categoryOptions,
  clients,
  entities,
  expense,
  onCancel,
  returnTo,
}: {
  categoryOptions: ExpenseCategoryOption[];
  clients: ClientOption[];
  entities: ClientEntityOption[];
  expense: EditableExpense;
  onCancel: () => void;
  returnTo: string;
}) {
  const [state, formAction] = useActionState(updateExpense, initialActionState);
  const sent = submittedValues(state);
  const [clientId, setClientId] = useState(sent.text("clientId", expense.clientId ?? ""));
  const [dueDate, setDueDate] = useState(sent.text("dueDate", expense.dueDate));
  const [recurring, setRecurring] = useState(sent.checkbox("enableRecurrence", expense.recurring));
  const [frequency, setFrequency] = useState(
    sent.text("recurrenceFrequency", expense.recurrenceFrequency ?? "monthly"),
  );
  // Cliente arquivado não vem na lista; sem ele aqui, salvar desfaria o vínculo em silêncio.
  const formClients =
    expense.clientId && !clients.some((client) => client.id === expense.clientId)
      ? [
          ...clients,
          { id: expense.clientId, name: expense.clientName ?? "Cliente", status: "archived" },
        ]
      : clients;
  const nextDate =
    recurring && dueDate && isExpenseRecurrence(frequency)
      ? // Sem trocar a data, vale o dia original da série depois de um mês curto (ADR-0027).
        seriesDate(
          dueDate,
          frequency,
          1,
          dueDate === expense.dueDate ? (expense.billingDay ?? null) : null,
        )
      : null;
  // Empresa arquivada não está nas opções. Sem o campo, o servidor mantém a que está salva.
  const keepsEntity =
    Boolean(expense.clientEntityId) &&
    clientId === expense.clientId &&
    !entities.some((entity) => entity.id === expense.clientEntityId);

  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <input name="id" type="hidden" value={expense.id} />
      <input name="returnTo" type="hidden" value={returnTo} />

      <div className="form-grid sm:grid-cols-2">
        <TextField
          className="sm:col-span-2"
          defaultValue={sent.text("description", expense.description)}
          label="Descrição"
          maxLength={200}
          minLength={2}
          name="description"
          required
        />
        <MoneyField
          defaultValue={sent.text("amount", String(expense.amount))}
          label="Valor"
          name="amount"
          required
        />
        <DateField
          defaultValue={sent.text("dueDate", expense.dueDate)}
          label="Vencimento"
          name="dueDate"
          onValueChange={setDueDate}
          required
        />
        <ExpenseCategoryField
          className="sm:col-span-2"
          defaultValue={sent.text("category", expense.category)}
          options={categoryOptions}
        />
        <ExpenseScopeFields
          className="sm:col-span-2"
          defaultPaidByCompany={sent.checkbox("paidByCompany", expense.paidByCompany ?? true)}
          defaultReimbursedBy={sent.text("reimbursedBy", expense.reimbursedBy ?? "")}
          defaultScope={sent.text("expenseScope", expense.expenseScope)}
        />
        {formClients.length ? (
          <ClientCombobox
            className="sm:col-span-2"
            clients={formClients}
            defaultFilter="all"
            defaultValue={clientId}
            hint="Vincule quando o custo existe por causa de um cliente. Sem vínculo, vale como custo geral."
            label="Cliente"
            onSelect={(client) => setClientId(client?.id ?? "")}
            optional
          />
        ) : (
          <input name="clientId" type="hidden" value={clientId} />
        )}
        {keepsEntity ? null : (
          <EntitySelect
            className="sm:col-span-2"
            clientId={clientId || null}
            defaultValue={sent.text("clientEntityId", expense.clientEntityId ?? "")}
            entities={entities}
          />
        )}
        <TextField
          className="sm:col-span-2"
          defaultValue={sent.text("notes", expense.notes ?? "")}
          label="Observações"
          maxLength={5000}
          multiline
          name="notes"
          optional
          rows={3}
        />
      </div>

      <ToggleCard
        checked={recurring}
        description="Ao marcar como paga, a próxima ocorrência nasce com o valor e o dia desta. As já pagas não mudam."
        name="enableRecurrence"
        onCheckedChange={setRecurring}
        title="Repetir esta despesa"
      >
        {recurring ? (
          <SelectField
            label="Com que frequência"
            name="recurrenceFrequency"
            onValueChange={setFrequency}
            options={expenseRecurrenceOptions}
            value={frequency}
          />
        ) : null}
      </ToggleCard>
      {nextDate || (expense.recurring && !recurring) ? (
        <p aria-live="polite" className="helper-note" role="note">
          <Icon className="size-4" name="info" />
          {nextDate ? (
            <span>
              Próxima depois desta: <strong>{formatDatePtBr(nextDate)}</strong>
            </span>
          ) : (
            <span>A série termina nesta despesa. Nenhuma outra será criada.</span>
          )}
        </p>
      ) : null}

      <AutoPayField defaultChecked={sent.checkbox("autoPay", expense.autoPay)} />

      <div className="modal-panel__actions -mx-[1.15rem] mt-1 -mb-[0.35rem]">
        <button className="modal-cancel" onClick={onCancel} type="button">
          Voltar
        </button>
        <SubmitButton idleLabel="Salvar alterações" pendingLabel="Salvando…" />
      </div>
    </Form>
  );
}
