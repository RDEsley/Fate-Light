"use client";

import { useActionState, useState } from "react";

import { createExpense } from "@/app/_actions/mvp";
import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions, TextField, ToggleCard } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import {
  ClientCombobox,
  DateField,
  EntitySelect,
  type ClientEntityOption,
  type ClientOption,
} from "@/components/ui/form-controls";
import { MoneyField } from "@/components/ui/money-field";
import { SelectField } from "@/components/ui/select-field";
import { type ExpenseCategoryOption } from "@/features/mvp/expense-categories";
import { expenseRecurrenceOptions } from "@/features/mvp/expense-recurrence";
import { initialActionState, submittedValues, type ActionState } from "@/lib/forms/action-state";

import { ExpenseCategoryField } from "./expense-category-field";
import { AutoPayField, ExpenseScopeFields } from "./expense-ownership-fields";

const expenseTypeOptions = [
  {
    description: "Custo fixo. Pode repetir todo mês, todo ano ou em outro intervalo.",
    label: "Fixa",
    value: "fixed",
  },
  {
    description: "Muda de valor ou acontece uma vez só — sem recorrência automática.",
    label: "Variável / avulsa",
    value: "variable",
  },
];

const statusOptions = [
  { description: "Ainda vai ser paga", label: "Pendente", value: "pending" },
  { description: "Já foi paga", label: "Paga", value: "paid" },
];

/** Valores iniciais de uma despesa que nasce de outro registro (um lembrete, por exemplo). */
export type ExpenseFormDefaults = {
  amount?: string;
  category?: string;
  clientEntityId?: string;
  clientId?: string;
  description?: string;
  dueDate?: string;
  enableRecurrence?: boolean;
  expenseType?: "fixed" | "variable";
  notes?: string;
  recurrenceFrequency?: string;
};

/**
 * Formulário único de despesa, usado em Despesas e na criação pela central de alertas, sempre
 * com `createExpense`: um só caminho de gravação, com as mesmas regras nos dois lugares.
 */
export function ExpenseForm({
  action = createExpense,
  categoryOptions,
  clients,
  defaults = {},
  entities = [],
  hiddenFields,
  submitLabel = "Criar despesa",
}: {
  action?: (state: ActionState, formData: FormData) => Promise<ActionState>;
  categoryOptions: ExpenseCategoryOption[];
  clients: ClientOption[];
  defaults?: ExpenseFormDefaults;
  entities?: ClientEntityOption[];
  hiddenFields?: Record<string, string>;
  submitLabel?: string;
}) {
  const [state, formAction] = useActionState(action, initialActionState);
  const sent = submittedValues(state);
  const [expenseType, setExpenseType] = useState(
    sent.text("expenseType", defaults.expenseType ?? "fixed"),
  );
  const [recurring, setRecurring] = useState(
    sent.checkbox("enableRecurrence", Boolean(defaults.enableRecurrence)),
  );
  // A empresa/marca depende do cliente escolhido, então o id vive aqui e não no combobox.
  const [clientId, setClientId] = useState(sent.text("clientId", defaults.clientId ?? ""));
  const hasEntities = Boolean(clientId) && entities.some((entity) => entity.clientId === clientId);

  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      {Object.entries(hiddenFields ?? {}).map(([name, value]) => (
        <input key={name} name={name} type="hidden" value={value} />
      ))}
      <div className="form-grid sm:grid-cols-2 lg:grid-cols-12">
        <TextField
          className="sm:col-span-2 lg:col-span-6"
          defaultValue={sent.text("description", defaults.description ?? "")}
          label="Descrição"
          maxLength={200}
          minLength={2}
          name="description"
          placeholder="Ex.: Hospedagem do site"
          required
        />
        <MoneyField
          className="lg:col-span-3"
          defaultValue={sent.text("amount", defaults.amount ?? "")}
          label="Valor"
          name="amount"
          required
        />
        <DateField
          className="lg:col-span-3"
          defaultValue={sent.text("dueDate", defaults.dueDate ?? "")}
          label="Vencimento ou data"
          name="dueDate"
          required
        />
        <ExpenseCategoryField
          className="lg:col-span-4"
          defaultValue={sent.text("category", defaults.category ?? "other")}
          options={categoryOptions}
        />
        <SelectField
          className="lg:col-span-4"
          hint="Fixa é aluguel ou assinatura. Variável é avulsa ou muda de valor. Só a fixa pode se repetir."
          label="Tipo"
          name="expenseType"
          onValueChange={setExpenseType}
          options={expenseTypeOptions}
          value={expenseType}
        />
        <SelectField
          className="sm:col-span-2 lg:col-span-4"
          defaultValue={sent.text("status", "pending")}
          hint="“Paga” registra o pagamento na data informada, não na de hoje. Em despesa que se repete, a próxima ocorrência nasce ao marcar como paga."
          label="Status"
          name="status"
          options={statusOptions}
        />
        <ExpenseScopeFields
          className="sm:col-span-2 lg:col-span-6"
          defaultPaidByCompany={sent.checkbox("paidByCompany", true)}
          defaultReimbursedBy={sent.text("reimbursedBy")}
          defaultScope={sent.text("expenseScope", "company")}
        />
        <ClientCombobox
          className={hasEntities ? "sm:col-span-2 lg:col-span-6" : "sm:col-span-2 lg:col-span-12"}
          clients={clients}
          defaultFilter="all"
          defaultValue={clientId}
          hint="Vincule quando o custo existe por causa de um cliente. Sem vínculo, vale como custo geral."
          label="Cliente"
          onSelect={(client) => setClientId(client?.id ?? "")}
          optional
        />
        <EntitySelect
          className="sm:col-span-2 lg:col-span-6"
          clientId={clientId || null}
          defaultValue={sent.text("clientEntityId", defaults.clientEntityId ?? "")}
          entities={entities}
        />
      </div>

      {expenseType === "fixed" ? (
        <ToggleCard
          checked={recurring}
          description="Ao marcar como paga, a próxima ocorrência é criada com o mesmo valor. Você pode encerrar a série depois."
          name="enableRecurrence"
          onCheckedChange={setRecurring}
          title="Repetir esta despesa"
        >
          {recurring ? (
            <SelectField
              defaultValue={sent.text(
                "recurrenceFrequency",
                defaults.recurrenceFrequency ?? "monthly",
              )}
              label="Com que frequência"
              name="recurrenceFrequency"
              options={expenseRecurrenceOptions}
            />
          ) : null}
        </ToggleCard>
      ) : null}

      <AutoPayField defaultChecked={sent.checkbox("autoPay", false)} />

      <TextField
        defaultValue={sent.text("notes", defaults.notes ?? "")}
        label="Observações"
        maxLength={5000}
        multiline
        name="notes"
        optional
        placeholder="Contrato, forma de pagamento, o que mais ajudar depois"
      />

      <FormActions>
        <SubmitButton idleLabel={submitLabel} />
      </FormActions>
    </Form>
  );
}
