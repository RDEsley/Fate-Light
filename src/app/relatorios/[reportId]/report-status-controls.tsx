"use client";

import type { ReactNode } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Form } from "@/components/ui/form";
import { DateField } from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";
import { formatDatePtBr } from "@/features/mvp/format";

import { setReportStatus } from "../actions";

const listFormat = new Intl.ListFormat("pt-BR", { type: "conjunction" });

function StatusForm({
  children,
  reportId,
  status,
}: {
  children: ReactNode;
  reportId: string;
  status: "draft" | "reviewed" | "sent";
}) {
  return (
    <Form action={setReportStatus} className="report-status__form">
      <input name="reportId" type="hidden" value={reportId} />
      <input name="status" type="hidden" value={status} />
      {children}
    </Form>
  );
}

/**
 * Passos do relatório: rascunho → revisado → enviado. Marcar como enviado pede a data (hoje por
 * padrão) e é o que tira o lembrete do período da Central de atenção; dá para desfazer pelo aviso.
 * Com etapa pendente, o envio pede confirmação dizendo o que falta: o lembrete some do mesmo jeito.
 */
export function ReportStatusControls({
  missing,
  reportId,
  sentOn,
  status,
  today,
}: {
  /** Etapas ainda não feitas, como "PDF anexado"; vazio quando só falta o envio. */
  missing: string[];
  reportId: string;
  sentOn: string | null;
  status: string;
  today: string;
}) {
  if (status === "sent") {
    return (
      <div className="report-status">
        <p className="report-status__done">
          <Icon className="size-4" name="check-circle" /> Enviado em {formatDatePtBr(sentOn)}.
        </p>
        <StatusForm reportId={reportId} status="reviewed">
          <SubmitButton
            idleLabel="Voltar para revisado"
            pendingLabel="Voltando…"
            variant="secondary"
          />
        </StatusForm>
      </div>
    );
  }
  return (
    <div className="report-status">
      {status === "draft" ? (
        <StatusForm reportId={reportId} status="reviewed">
          <SubmitButton idleLabel="Marcar como revisado" pendingLabel="Marcando…" />
        </StatusForm>
      ) : (
        <StatusForm reportId={reportId} status="draft">
          <SubmitButton
            idleLabel="Voltar para rascunho"
            pendingLabel="Voltando…"
            variant="secondary"
          />
        </StatusForm>
      )}
      <StatusForm reportId={reportId} status="sent">
        <DateField
          defaultValue={today}
          hint="O dia em que o relatório chegou ao cliente. Marcar como enviado tira o lembrete do período da Central de atenção."
          label="Data do envio"
          name="sentOn"
          required
        />
        {missing.length ? (
          <ConfirmDialog
            className="button button--secondary"
            confirmLabel="Marcar mesmo assim"
            confirmation={`Ainda falta: ${listFormat.format(missing)}. Marcar como enviado tira o lembrete do período, e a tela deixa de cobrar o que falta.`}
            icon="alert"
            label="Marcar como enviado"
            title="O relatório está incompleto"
            tone="default"
          />
        ) : (
          <SubmitButton
            idleLabel="Marcar como enviado"
            pendingLabel="Marcando…"
            variant="secondary"
          />
        )}
      </StatusForm>
    </div>
  );
}
