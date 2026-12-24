"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { FormActions, FormSection, TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { DateField } from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";
import { IntegerField } from "@/components/ui/integer-field";
import { MoneyField } from "@/components/ui/money-field";
import { SelectField } from "@/components/ui/select-field";
import { formatDatePtBr } from "@/features/mvp/format";
import {
  defaultReminderLeadDays,
  fallbackReportDay,
  maxReminderLeadDays,
  weekdayLabels,
} from "@/features/reports/reminder";
import { reportTemplateLabels } from "@/features/reports/schema";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { saveReportSettings } from "@/app/relatorios/actions";

export type ReportSettingsValues = {
  anchor: string;
  cycleStartDay: number | null;
  dayOfMonth: number | null;
  frequency: string;
  leadDays: number;
  managementStartedOn: string | null;
  reportKey: string;
  targetCostPerResult: number | string | null;
  targetRoas: number | string | null;
  template: string;
  weekday: number | null;
};

const templateOptions = Object.entries(reportTemplateLabels).map(([value, label]) => ({
  label,
  value,
}));
const weekdayOptions = weekdayLabels.map((label, index) => ({
  label: label[0].toUpperCase() + label.slice(1),
  value: String(index + 1),
}));

/**
 * Configuração de relatórios do cliente: código usado pela importação, modelo, metas, início da
 * gestão e o lembrete de envio. O lembrete não cria nada em Alertas: ele é calculado e some
 * quando o relatório do período é marcado como enviado (ADR-0039).
 */
export function ReportSettingsForm({
  clientId,
  defaultStart,
  hasRecurringBilling,
  reminderSummary,
  values,
}: {
  clientId: string;
  /** Início da gestão calculado (contrato, 1º pagamento), mostrado como padrão. */
  defaultStart: string | null;
  hasRecurringBilling: boolean;
  reminderSummary: string;
  values: ReportSettingsValues;
}) {
  const [state, formAction] = useActionState(saveReportSettings, initialActionState);
  const sent = submittedValues(state);
  const [frequency, setFrequency] = useState(sent.text("frequency", values.frequency));
  const [anchor, setAnchor] = useState(
    sent.text("anchor", values.anchor === "weekday" ? "billing" : values.anchor),
  );
  const showFixedDay =
    frequency === "monthly" && (anchor === "day_of_month" || !hasRecurringBilling);

  return (
    <Form action={formAction} className="grid gap-5" state={state}>
      <input name="clientId" type="hidden" value={clientId} />
      <FormSection heading="h2" title="Relatório">
        <div className="form-grid sm:grid-cols-2">
          <TextField
            defaultValue={sent.text("reportKey", values.reportKey)}
            hint="Código estável que o arquivo de importação usa no campo client_key. Minúsculas, números e hífen; não mude depois que o agente já estiver usando."
            label="Código do cliente"
            maxLength={40}
            minLength={3}
            name="reportKey"
            required
          />
          <SelectField
            defaultValue={sent.text("template", values.template)}
            label="Modelo"
            name="template"
            options={templateOptions}
          />
          <IntegerField
            defaultValue={sent.text("cycleStartDay", values.cycleStartDay?.toString() ?? "")}
            hint="Para cliente que fecha o mês no dia da cobrança: com 14, o relatório vai de 14/11 a 13/12. De 1 a 28. Vazio, o relatório é do mês civil."
            label="Dia do ciclo"
            max={28}
            min={1}
            name="cycleStartDay"
            optional
          />
          <DateField
            defaultValue={sent.text("managementStartedOn", values.managementStartedOn ?? "")}
            hint={
              defaultStart
                ? `Sem data, vale ${formatDatePtBr(defaultStart)} (contrato, primeiro pagamento ou primeiro mês com números).`
                : "Sem data, vale o contrato, o primeiro pagamento ou o primeiro mês com números."
            }
            label="Início da gestão"
            name="managementStartedOn"
            optional
          />
          <MoneyField
            defaultValue={
              sent.resubmitting ? sent.text("targetCostPerResult") : values.targetCostPerResult
            }
            hint="Quanto o cliente aceita pagar por contato ou venda. Aparece no relatório."
            label="Meta de custo por resultado"
            name="targetCostPerResult"
            optional
          />
          <TextField
            defaultValue={sent.text(
              "targetRoas",
              values.targetRoas === null ? "" : String(values.targetRoas).replace(".", ","),
            )}
            hint="Só para e-commerce: receita dividida pelo investimento. Ex.: 4,5."
            inputMode="decimal"
            label="Meta de ROAS"
            maxLength={8}
            name="targetRoas"
            optional
          />
        </div>
      </FormSection>

      <FormSection heading="h2" title="Lembrete de envio">
        <ChoiceChips
          defaultValue={frequency}
          label="Frequência"
          name="frequency"
          onValueChange={setFrequency}
          options={[
            { label: "Desligado", value: "off" },
            { label: "Mensal", value: "monthly" },
            { label: "Semanal", value: "weekly" },
          ]}
        />
        {frequency === "monthly" ? (
          <ChoiceChips
            defaultValue={anchor}
            label="Quando enviar"
            name="anchor"
            onValueChange={setAnchor}
            options={[
              { label: "Antes do vencimento da cobrança", value: "billing" },
              { label: "Dia fixo do mês", value: "day_of_month" },
            ]}
          />
        ) : null}
        {frequency === "monthly" && anchor === "billing" && !hasRecurringBilling ? (
          <p className="helper-note" role="status">
            <Icon className="size-4" name="alert" />
            Este cliente não tem cobrança recorrente ativa. Até ter, o lembrete usa o dia fixo
            abaixo.
          </p>
        ) : null}
        <div className="form-grid sm:grid-cols-2">
          {showFixedDay ? (
            <IntegerField
              defaultValue={Number(
                sent.text("dayOfMonth", String(values.dayOfMonth ?? fallbackReportDay)),
              )}
              hint="Em meses mais curtos, o dia 31 cai no último dia do mês."
              label="Dia do mês"
              max={31}
              min={1}
              name="dayOfMonth"
              required
            />
          ) : null}
          {frequency === "weekly" ? (
            <SelectField
              defaultValue={sent.text("weekday", String(values.weekday ?? 1))}
              label="Dia da semana"
              name="weekday"
              options={weekdayOptions}
            />
          ) : null}
          {frequency !== "off" ? (
            <IntegerField
              defaultValue={Number(
                sent.text("leadDays", String(values.leadDays ?? defaultReminderLeadDays)),
              )}
              hint={`Quantos dias antes da data o lembrete pede o envio. De 0 a ${maxReminderLeadDays}.`}
              label="Antecedência (dias)"
              max={maxReminderLeadDays}
              min={0}
              name="leadDays"
              required
            />
          ) : null}
        </div>
        <p className="text-muted text-sm">{reminderSummary}</p>
      </FormSection>

      <FormActions>
        <SubmitButton idleLabel="Salvar configuração" />
      </FormActions>
    </Form>
  );
}
