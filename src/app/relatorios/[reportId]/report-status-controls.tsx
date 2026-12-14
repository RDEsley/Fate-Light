"use client";

import type { ReactNode } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { Form } from "@/components/ui/form";
import { DateField } from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";
import { formatDatePtBr } from "@/features/mvp/format";

import { setReportStatus } from "../actions";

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
 */
export function ReportStatusControls({
  reportId,
  sentOn,
  status,
  today,
}: {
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
          <SubmitButton
            idleLabel="Marcar como revisado"
            pendingLabel="Marcando…"
            variant="secondary"
          />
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
        <SubmitButton idleLabel="Marcar como enviado" pendingLabel="Marcando…" />
      </StatusForm>
    </div>
  );
}
