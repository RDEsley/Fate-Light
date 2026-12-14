"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions, TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { SelectField } from "@/components/ui/select-field";
import { reportTemplateLabels, type ReportAction } from "@/features/reports/schema";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { saveReportContent } from "../actions";

const maxActions = 20;
const templateOptions = Object.entries(reportTemplateLabels).map(([value, label]) => ({
  label,
  value,
}));

type Row = ReportAction & { key: number };

/**
 * Textos do relatório: destaque, ações (frente de trabalho, o que foi feito e o resultado) e
 * próximos passos, um por linha. Relatório enviado fica só para leitura até voltar a revisado.
 */
export function ReportContentForm({
  actions,
  highlight,
  nextSteps,
  readOnly,
  reportId,
  template,
}: {
  actions: ReportAction[];
  highlight: string | null;
  nextSteps: string[];
  readOnly: boolean;
  reportId: string;
  template: string;
}) {
  const [state, formAction] = useActionState(saveReportContent, initialActionState);
  const sent = submittedValues(state);
  const [rows, setRows] = useState<Row[]>(() =>
    (actions.length ? actions : [{ action: "", front: "", result: "" }]).map((action, key) => ({
      ...action,
      key,
    })),
  );
  const [nextKey, setNextKey] = useState(rows.length);
  // Depois de uma recusa o React volta os campos ao valor inicial; o enviado vale mais.
  const sentFronts = sent.list("actionFront");
  const sentTexts = sent.list("actionText");
  const sentResults = sent.list("actionResult");

  function addRow() {
    setRows((current) => [...current, { action: "", front: "", key: nextKey, result: "" }]);
    setNextKey((key) => key + 1);
  }

  function removeRow(key: number) {
    setRows((current) => current.filter((row) => row.key !== key));
  }

  if (readOnly) {
    return (
      <p className="helper-note" role="status">
        <Icon className="size-4" name="info" />
        Relatório enviado: o texto fica como o cliente recebeu. Para corrigir, volte para
        “Revisado”.
      </p>
    );
  }

  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <input name="reportId" type="hidden" value={reportId} />
      <SelectField
        defaultValue={sent.text("template", template)}
        hint="Serviço local mede contatos (WhatsApp, telefone, formulário). E-commerce mede vendas, receita e ROAS."
        label="Modelo"
        name="template"
        options={templateOptions}
      />
      <TextField
        defaultValue={sent.text("highlight", highlight ?? "")}
        hint="Duas ou três frases com o que mais importa no período, em linguagem do cliente."
        label="Destaque do período"
        maxLength={1200}
        multiline
        name="highlight"
        optional
        rows={3}
      />

      <fieldset className="report-action-editor">
        <legend className="field__label">O que fizemos</legend>
        {rows.map((row, index) => (
          <div className="report-action-editor__row" key={row.key}>
            <TextField
              defaultValue={sentFronts?.[index] ?? row.front}
              label={`Frente ${index + 1}`}
              maxLength={60}
              name="actionFront"
              optional
              placeholder="Ex.: Google Ads"
            />
            <TextField
              defaultValue={sentTexts?.[index] ?? row.action}
              label={`Ação ${index + 1}`}
              maxLength={300}
              name="actionText"
              optional
              placeholder="Ex.: Pausamos palavras que só traziam curiosos"
            />
            <TextField
              defaultValue={sentResults?.[index] ?? row.result}
              label={`Resultado ${index + 1}`}
              maxLength={300}
              name="actionResult"
              optional
              placeholder="Ex.: Custo por contato caiu 18%"
            />
            <button
              aria-label={`Remover ação ${index + 1}`}
              className="button button--secondary button--small report-action-editor__remove"
              onClick={() => removeRow(row.key)}
              type="button"
            >
              <Icon className="size-4" name="trash" />
            </button>
          </div>
        ))}
        {rows.length < maxActions ? (
          <button className="button button--secondary button--small" onClick={addRow} type="button">
            <Icon className="size-4" name="plus" /> Adicionar ação
          </button>
        ) : null}
      </fieldset>

      <TextField
        defaultValue={sent.text("nextSteps", nextSteps.join("\n"))}
        hint="Um passo por linha. As sugestões ao lado ajudam a escolher."
        label="Próximos passos"
        maxLength={3200}
        multiline
        name="nextSteps"
        optional
        rows={4}
      />
      <FormActions>
        <SubmitButton idleLabel="Salvar textos" />
      </FormActions>
    </Form>
  );
}
