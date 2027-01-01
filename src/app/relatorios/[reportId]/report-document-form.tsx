"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions } from "@/components/ui/field";
import { FileField } from "@/components/ui/file-field";
import { Form } from "@/components/ui/form";
import { maxFiscalDocumentBytes } from "@/features/documents/fiscal-document";
import { initialActionState } from "@/lib/forms/action-state";

import { uploadReportDocument } from "../actions";

/** Anexo do PDF final. Outro arquivo vira nova versão; a anterior continua guardada. */
export function ReportDocumentForm({
  hasDocument,
  reportId,
}: {
  hasDocument: boolean;
  reportId: string;
}) {
  const [state, formAction] = useActionState(uploadReportDocument, initialActionState);
  return (
    <Form action={formAction} className="grid gap-3" state={state}>
      <input name="reportId" type="hidden" value={reportId} />
      <FileField
        accept=".pdf,application/pdf"
        help={
          hasDocument
            ? "Enviar outro PDF cria uma nova versão; a anterior fica guardada."
            : "PDF de até 4 MB · acesso privado"
        }
        label={hasDocument ? "Nova versão do PDF" : "PDF do relatório"}
        maxBytes={maxFiscalDocumentBytes}
        name="document"
        tooLargeMessage="O PDF ultrapassa o limite de 4 MB."
      />
      <FormActions>
        <SubmitButton
          idleLabel={hasDocument ? "Enviar nova versão" : "Anexar PDF"}
          pendingLabel="Enviando…"
        />
      </FormActions>
    </Form>
  );
}
