"use client";

import { useActionState, useEffect, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions, TextField } from "@/components/ui/field";
import { FileField } from "@/components/ui/file-field";
import { Form } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { pushToast } from "@/components/ui/toast-store";
import { formatCurrency } from "@/features/mvp/format";
import { maxReportFileBytes } from "@/features/reports/schema";

import { confirmReportImport, previewReportImport, type ReportImportState } from "./actions";

const idle: ReportImportState = { status: "idle" };

function useErrorToast(state: ReportImportState) {
  useEffect(() => {
    if (state.status !== "error" || !state.message) return;
    pushToast({
      group: "form",
      message: [state.message, ...(state.issues ?? [])].join(" "),
      title: "Arquivo não importado",
      tone: "error",
    });
  }, [state]);
}

/**
 * Importação do arquivo do relatório (JSON no formato de `docs/reports/`): primeiro a prévia, que
 * não grava nada; depois a confirmação, que grava tudo de uma vez ou nada.
 */
export function ImportPanel() {
  const [previewState, previewAction] = useActionState(previewReportImport, idle);
  const [confirmState, confirmAction] = useActionState(confirmReportImport, idle);
  const [dismissed, setDismissed] = useState<ReportImportState | null>(null);
  useErrorToast(previewState);
  useErrorToast(confirmState);
  const preview =
    previewState.status === "preview" && dismissed !== previewState ? previewState.preview : null;

  if (preview) {
    return (
      <div className="grid gap-4" aria-live="polite">
        <div className="report-import-preview">
          <p>
            <strong>{preview.clientName}</strong> · {preview.template}
          </p>
          <ul className="report-import-preview__periods">
            {preview.periods.map((period) => (
              <li key={period.label}>
                <span>{period.label}</span>
                <span className="text-muted">
                  {period.spend !== null ? (
                    <span data-financial-value>{formatCurrency(period.spend)}</span>
                  ) : (
                    "sem investimento"
                  )}{" "}
                  · {period.conversions ?? "—"} resultados
                  {period.exists ? " · atualiza" : " · novo"}
                </span>
              </li>
            ))}
          </ul>
          {preview.baseline ? <p className="text-sm">Linha de base: {preview.baseline}.</p> : null}
          {preview.report ? (
            <p className="text-sm">
              Textos do relatório de {preview.report.label}
              {preview.report.locked ? " (já enviado: os textos não mudam)" : ""}.
            </p>
          ) : null}
          {preview.warnings.length ? (
            <ul className="helper-note mt-2 grid gap-1" role="status">
              {preview.warnings.map((warning) => (
                <li className="flex items-start gap-2" key={warning}>
                  <Icon className="mt-0.5 size-4 shrink-0" name="alert" /> {warning}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <Form action={confirmAction} className="flex flex-wrap justify-end gap-2">
          <input name="payload" type="hidden" value={preview.payload} />
          <button
            className="button button--secondary"
            onClick={() => setDismissed(previewState)}
            type="button"
          >
            Voltar e corrigir
          </button>
          <SubmitButton idleLabel="Confirmar importação" pendingLabel="Importando…" />
        </Form>
      </div>
    );
  }

  return (
    <Form action={previewAction} className="grid gap-4">
      <FileField
        accept=".json,application/json"
        help="Arquivo .json de até 256 KB. Ele não fica guardado: só os números e os textos."
        label="Arquivo do relatório"
        maxBytes={maxReportFileBytes}
        name="file"
        optional
        tooLargeMessage="O arquivo passa de 256 KB."
      />
      <TextField
        defaultValue={previewState.text ?? previewState.preview?.payload ?? ""}
        hint="Use quando o agente entregar o JSON como texto. Com arquivo escolhido, este campo é ignorado."
        label="Ou cole o conteúdo"
        multiline
        name="payload"
        optional
        placeholder='{"schema_version": 2, "client_key": "…"}'
        rows={5}
      />
      <FormActions>
        <SubmitButton idleLabel="Ver prévia" pendingLabel="Conferindo…" />
      </FormActions>
    </Form>
  );
}
