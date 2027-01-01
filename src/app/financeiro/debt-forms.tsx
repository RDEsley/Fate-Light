"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormActions, TextField, ToggleCard } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { DateField } from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";
import { IntegerField } from "@/components/ui/integer-field";
import { Modal } from "@/components/ui/modal";
import { MoneyField } from "@/components/ui/money-field";
import { PercentField } from "@/components/ui/percent-field";
import { formatCurrency } from "@/features/mvp/format";
import { extraPaymentSavings } from "@/features/planning/debt";
import { initialActionState, submittedValues, type ActionState } from "@/lib/forms/action-state";

import { createDebt, createDebtExpense, deleteDebt, updateDebt } from "./actions";

export type DebtView = {
  balanceCents: number;
  dueDay: number;
  id: string;
  installmentCents: number;
  linked: boolean;
  name: string;
  rate: number;
};

const canonical = (cents: number) => (cents / 100).toFixed(2);

function DebtFields({ debt, state }: { debt?: DebtView; state: ActionState }) {
  const sent = submittedValues(state);
  return (
    <div className="form-grid sm:grid-cols-2">
      <TextField
        defaultValue={sent.text("name", debt?.name)}
        label="Nome ou credor"
        maxLength={120}
        minLength={2}
        name="name"
        placeholder="Ex.: Empréstimo do banco"
        required
      />
      <MoneyField
        defaultValue={sent.text("balance", debt ? canonical(debt.balanceCents) : "")}
        label="Saldo devedor"
        name="balance"
        required
      />
      <PercentField
        defaultValue={sent.text("rate", debt ? String(debt.rate / 1_000) : "")}
        hint="Está no contrato ou no aplicativo do banco. Em branco conta como sem juros."
        label="Juros ao mês"
        name="rate"
        optional
      />
      <MoneyField
        defaultValue={sent.text("installment", debt ? canonical(debt.installmentCents) : "")}
        label="Parcela mensal"
        name="installment"
        required
      />
      <IntegerField
        defaultValue={sent.text("dueDay", debt ? String(debt.dueDay) : "")}
        label="Dia do vencimento"
        max={31}
        min={1}
        name="dueDay"
        required
      />
    </div>
  );
}

export function DebtForm() {
  const [state, formAction] = useActionState(createDebt, initialActionState);
  const sent = submittedValues(state);
  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <DebtFields state={state} />
      <ToggleCard
        defaultChecked={sent.checkbox("createExpense", true)}
        description="Pagar a parcela em Despesas reduz o saldo devedor sozinho. Desligue se ela já está cadastrada."
        name="createExpense"
        title="Criar a despesa da parcela todo mês"
      />
      <FormActions>
        <SubmitButton idleLabel="Cadastrar dívida" />
      </FormActions>
    </Form>
  );
}

export function DebtActions({ debt }: { debt: DebtView }) {
  const [open, setOpen] = useState<"edit" | "extra" | "installment" | null>(null);
  const close = () => setOpen(null);
  const settled = debt.balanceCents === 0;
  return (
    <div className="destination-card__actions">
      {settled ? null : (
        <button
          aria-label={`Pagamento extra em ${debt.name}`}
          className="button button--secondary button--small"
          onClick={() => setOpen("extra")}
          type="button"
        >
          Pagamento extra
        </button>
      )}
      {settled || debt.linked ? null : (
        <button
          aria-label={`Criar parcela de ${debt.name}`}
          className="button button--ghost button--small"
          onClick={() => setOpen("installment")}
          type="button"
        >
          Criar parcela
        </button>
      )}
      <button
        aria-label={`Editar ${debt.name}`}
        className="button button--ghost button--small"
        onClick={() => setOpen("edit")}
        type="button"
      >
        <Icon className="size-4" name="edit" />
      </button>
      <Modal
        description="Cria uma despesa a pagar. O saldo devedor cai quando você der baixa nela."
        icon="wallet"
        onClose={close}
        open={open === "extra" || open === "installment"}
        title={open === "extra" ? `Pagamento extra: ${debt.name}` : `Parcela: ${debt.name}`}
      >
        {open === "extra" || open === "installment" ? (
          <DebtExpenseForm debt={debt} onCancel={close} recurring={open === "installment"} />
        ) : null}
      </Modal>
      <Modal icon="edit" onClose={close} open={open === "edit"} title={`Editar ${debt.name}`}>
        {open === "edit" ? <EditDebtForm debt={debt} onCancel={close} /> : null}
      </Modal>
    </div>
  );
}

function DebtExpenseForm({
  debt,
  onCancel,
  recurring,
}: {
  debt: DebtView;
  onCancel: () => void;
  recurring: boolean;
}) {
  const [state, formAction] = useActionState(createDebtExpense, initialActionState);
  const sent = submittedValues(state);
  const [cents, setCents] = useState<number | null>(null);
  const savings = !recurring && cents ? extraPaymentSavings(debt, cents) : null;
  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <input name="debtId" type="hidden" value={debt.id} />
      <input name="recurring" type="hidden" value={String(recurring)} />
      <div className="form-grid sm:grid-cols-2">
        <MoneyField
          defaultValue={sent.text("amount", recurring ? canonical(debt.installmentCents) : "")}
          label="Valor"
          name="amount"
          onCentsChange={setCents}
          required
        />
        <DateField
          defaultValue={sent.text("dueOn")}
          label={recurring ? "Próximo vencimento" : "Quando vai pagar"}
          name="dueOn"
          required
        />
      </div>
      {recurring ? null : (
        <p aria-live="polite" className="planning-note">
          {savings
            ? `Economiza ${formatCurrency(savings.interestCents / 100)} em juros e termina ${savings.months} ${savings.months === 1 ? "mês" : "meses"} antes.`
            : "Digite o valor para ver quanto ele economiza."}
        </p>
      )}
      <div className="modal-panel__actions -mx-[1.15rem] mt-1 -mb-[0.35rem]">
        <button className="modal-cancel" onClick={onCancel} type="button">
          Voltar
        </button>
        <SubmitButton idleLabel="Criar despesa" />
      </div>
    </Form>
  );
}

function EditDebtForm({ debt, onCancel }: { debt: DebtView; onCancel: () => void }) {
  const [state, formAction] = useActionState(updateDebt, initialActionState);
  return (
    <div className="grid gap-4">
      <Form action={formAction} className="grid gap-4" state={state}>
        <input name="id" type="hidden" value={debt.id} />
        <DebtFields debt={debt} state={state} />
        <div className="modal-panel__actions -mx-[1.15rem] mt-1 -mb-[0.35rem]">
          <button className="modal-cancel" onClick={onCancel} type="button">
            Voltar
          </button>
          <SubmitButton idleLabel="Salvar" />
        </div>
      </Form>
      <form action={deleteDebt} className="planning-toggle">
        <input name="id" type="hidden" value={debt.id} />
        <ConfirmDialog
          className="button button--danger-outline button--small"
          confirmLabel="Excluir dívida"
          confirmation="O acompanhamento desta dívida será apagado. As despesas ligadas continuam em Despesas."
          label="Excluir dívida"
          title={`Excluir ${debt.name}?`}
        />
      </form>
    </div>
  );
}
