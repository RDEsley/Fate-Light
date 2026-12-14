"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions, TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { saveMetricsNote } from "@/app/relatorios/actions";

/** Anotação interna do mês: contexto para quem escreve o relatório, fora do que o cliente lê. */
export function MetricsNoteForm({
  label,
  metricsId,
  note,
}: {
  label: string;
  metricsId: string;
  note: string | null;
}) {
  const [state, formAction] = useActionState(saveMetricsNote, initialActionState);
  const sent = submittedValues(state);
  return (
    <Form action={formAction} className="grid gap-3" state={state}>
      <input name="metricsId" type="hidden" value={metricsId} />
      <TextField
        defaultValue={sent.text("internalNote", note ?? "")}
        hint="Ex.: cliente mudou o horário de atendimento, ficou sem estoque, abriu filial. Fica só aqui."
        label={label}
        maxLength={2000}
        multiline
        name="internalNote"
        optional
        rows={3}
      />
      <FormActions>
        <SubmitButton idleLabel="Salvar anotação" variant="primary" />
      </FormActions>
    </Form>
  );
}
