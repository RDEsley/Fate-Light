"use client";

import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { ClientCombobox, type ClientOption } from "@/components/ui/form-controls";
import { SelectField, type SelectOption } from "@/components/ui/select-field";

import { openReportForPeriod } from "./actions";

/** Abre o relatório de um cliente num mês; se ainda não existe, nasce o rascunho. */
export function NewReportForm({
  clients,
  defaultClientId,
  defaultPeriod,
  periods,
}: {
  clients: ClientOption[];
  defaultClientId?: string;
  defaultPeriod: string;
  periods: SelectOption[];
}) {
  return (
    <Form action={openReportForPeriod} className="grid gap-4">
      <div className="form-grid sm:grid-cols-2">
        <ClientCombobox clients={clients} defaultValue={defaultClientId} />
        <SelectField
          defaultValue={defaultPeriod}
          label="Período"
          name="period"
          options={periods}
        />
      </div>
      <FormActions>
        <SubmitButton idleLabel="Abrir relatório" pendingLabel="Abrindo…" />
      </FormActions>
    </Form>
  );
}
