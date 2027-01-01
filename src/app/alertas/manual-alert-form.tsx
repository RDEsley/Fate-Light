"use client";

import { useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { FormActions, TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { ClientCombobox, DateField, type ClientOption } from "@/components/ui/form-controls";
import { FormMore } from "@/components/ui/form-panel";
import { MoneyField } from "@/components/ui/money-field";
import { SelectField } from "@/components/ui/select-field";
import { alertRecurrences, type AlertRecurrence } from "@/features/alerts/board";
import { amountInText } from "@/features/alerts/amount-in-text";
import { addDays, formatCurrency } from "@/features/mvp/format";

import { createManualAlert, updateManualAlert } from "./actions";

const shortcuts = [
  { days: 1, label: "Amanhã" },
  { days: 7, label: "Em 7 dias" },
  { days: 15, label: "Em 15 dias" },
  { days: 30, label: "Em 30 dias" },
];

/**
 * As mesmas regras do servidor, conferidas antes do envio: só espaços passam no `minLength` do
 * HTML, e a recusa do servidor recarregava a página e apagava o que foi digitado.
 */
export function validateManualAlert(formData: FormData) {
  const errors: Record<string, string> = {};
  if (String(formData.get("title") ?? "").trim().length < 2) {
    errors.title = "Escreva o que lembrar, com pelo menos 2 letras.";
  }
  if (String(formData.get("notes") ?? "").trim().length > 1000) {
    errors.notes = "A observação passa de 1.000 caracteres.";
  }
  return errors;
}

/** Lembrete existente, quando o formulário é de edição. */
export type ManualAlertDraft = {
  amount?: number | null;
  clientId: string | null;
  dueOn: string;
  id: string;
  notes: string | null;
  recurrence: AlertRecurrence;
  severity: "danger" | "warning";
  title: string;
};

/**
 * Novo lembrete — ou a edição de um existente, quando `alert` é informado. Na criação a data
 * começa vazia, como todo campo de data obrigatório; os atalhos só a preenchem. Cliente e
 * repetição são opcionais e ficam recolhidos, abrindo sozinhos se o lembrete já os usa.
 */
export function ManualAlertForm({
  alert,
  clients = [],
  defaultClientId,
  today,
}: {
  alert?: ManualAlertDraft;
  clients?: ClientOption[];
  /** Cliente pré-escolhido num novo lembrete (vindo da ficha). */
  defaultClientId?: string;
  today: string;
}) {
  const [date, setDate] = useState(alert?.dueOn ?? "");
  // O valor já foi digitado no texto ("R$ 1.609.60"). Aqui ele só é sugerido, nunca convertido.
  const suggested =
    alert && !alert.amount ? amountInText(`${alert.title} ${alert.notes ?? ""}`) : null;

  return (
    <Form
      action={alert ? updateManualAlert : createManualAlert}
      className="grid gap-4"
      validate={validateManualAlert}
    >
      {alert ? <input name="id" type="hidden" value={alert.id} /> : null}
      <div className="form-grid sm:grid-cols-2">
        <TextField
          className="sm:col-span-2"
          defaultValue={alert?.title}
          label="O que lembrar"
          maxLength={120}
          minLength={2}
          name="title"
          placeholder="Ex.: renovar contrato, enviar relatório, ligar para o cliente"
          required
        />
        <div className="grid content-start gap-2">
          <DateField
            // A chave refaz o campo quando um atalho escolhe a data por ele.
            defaultValue={date}
            key={date}
            label="Quando"
            name="dueOn"
            onValueChange={setDate}
            required
          />
          <div aria-label="Atalhos de data" className="date-shortcuts" role="group">
            {shortcuts.map((shortcut) => {
              const value = addDays(today, shortcut.days);
              return (
                <button
                  aria-pressed={date === value}
                  key={shortcut.days}
                  onClick={() => setDate(value)}
                  type="button"
                >
                  {shortcut.label}
                </button>
              );
            })}
          </div>
        </div>
        <ChoiceChips
          defaultValue={alert?.severity ?? "warning"}
          label="Prioridade"
          name="severity"
          options={[
            { label: "Atenção", value: "warning" },
            { label: "Urgente", value: "danger" },
          ]}
        />
      </div>
      <MoneyField
        defaultValue={alert?.amount ? String(alert.amount) : ""}
        hint={
          suggested
            ? `O texto cita ${formatCurrency(suggested)}. Preencha aqui para o valor aparecer formatado.`
            : "Só uma referência: não entra no caixa nem nas despesas."
        }
        label="Valor"
        name="amount"
        optional
      />
      <FormMore
        defaultOpen={Boolean(
          defaultClientId || (alert && (alert.clientId || alert.recurrence !== "none")),
        )}
        description="Vincular a um cliente ou repetir o lembrete"
        title="Personalizar lembrete"
      >
        <div className="form-grid sm:grid-cols-2">
          {clients.length ? (
            <ClientCombobox
              clients={clients}
              defaultFilter="all"
              defaultValue={alert?.clientId ?? defaultClientId ?? ""}
              hint="O lembrete aparece na ficha do cliente e leva direto até ela."
              label="Cliente"
              name="clientId"
              optional
            />
          ) : null}
          <SelectField
            defaultValue={alert?.recurrence ?? "none"}
            hint="Ao resolver, o próximo lembrete é criado na data seguinte da série."
            label="Repetir"
            name="recurrence"
            options={alertRecurrences}
          />
        </div>
      </FormMore>
      <TextField
        defaultValue={alert?.notes ?? undefined}
        label="Observação"
        maxLength={1000}
        multiline
        name="notes"
        optional
        placeholder="Contexto, combinados ou o próximo passo"
        rows={2}
      />
      <FormActions>
        <SubmitButton
          idleLabel={alert ? "Salvar alterações" : "Criar alerta"}
          pendingLabel={alert ? "Salvando…" : "Criando…"}
        />
      </FormActions>
    </Form>
  );
}
