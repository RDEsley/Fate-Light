"use client";

import { useState } from "react";

import { markExpensePaid } from "@/app/_actions/mvp";
import { SubmitButton } from "@/app/_components/submit-button";
import { PaymentDateField } from "@/app/cobrancas/payment-date-field";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { FileField } from "@/components/ui/file-field";
import { Form } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { maxFiscalDocumentBytes } from "@/features/documents/fiscal-document";
import { persistedToCents } from "@/features/mvp/money";
import { paymentMethodOptions } from "@/features/mvp/payment-methods";

import { PaymentSourceFields } from "./payment-source-fields";

/**
 * Baixa de despesa em um diálogo curto, igual ao de receber cobrança: confirma o valor,
 * avisa quando a série vai agendar a próxima, pergunta a forma e o dia do pagamento e aceita a
 * nota fiscal junto, para ela não depender de uma segunda visita a Despesas.
 */
export function SettleExpenseButton({
  amount,
  amountLabel,
  description,
  expenseId,
  paidByCompany = true,
  recurring,
  returnTo,
}: {
  /** Valor da despesa, para o pagamento dividido dizer quanto sai por fora. */
  amount: number | string | null;
  amountLabel: string;
  description: string;
  expenseId: string;
  /** O que a despesa já diz sobre de onde sai o dinheiro (ADR-0037); a baixa pode trocar. */
  paidByCompany?: boolean;
  /** Série ativa: pagar já cria a próxima ocorrência. */
  recurring: boolean;
  returnTo?: string;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      <button
        aria-label={`Pagar ${description}`}
        className="button button--primary button--small"
        onClick={() => setOpen(true)}
        type="button"
      >
        Pagar
      </button>
      <Modal
        description={
          recurring
            ? `${amountLabel} · ao pagar, a próxima ocorrência é criada automaticamente.`
            : `${amountLabel} · confirme quando o pagamento saiu.`
        }
        icon="wallet"
        onClose={close}
        open={open}
        title={`Pagar ${description}`}
      >
        <Form action={markExpensePaid} className="grid gap-4">
          <input name="id" type="hidden" value={expenseId} />
          {returnTo ? <input name="returnTo" type="hidden" value={returnTo} /> : null}
          <ChoiceChips
            defaultValue="Pix"
            label="Forma de pagamento"
            name="paymentMethod"
            options={paymentMethodOptions}
          />
          <PaymentDateField />
          <PaymentSourceFields
            amountCents={persistedToCents(amount) ?? 0}
            paidByCompany={paidByCompany}
          />
          <FileField
            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            help="PDF ou imagem de até 4 MB · acesso privado"
            label="Nota fiscal"
            maxBytes={maxFiscalDocumentBytes}
            name="invoice"
            optional
            tooLargeMessage="A nota fiscal ultrapassa o limite de 4 MB."
          />
          <div className="modal-panel__actions -mx-[1.15rem] mt-1 -mb-[0.35rem]">
            <button className="modal-cancel" onClick={close} type="button">
              Voltar
            </button>
            <SubmitButton idleLabel="Marcar como paga" pendingLabel="Registrando…" />
          </div>
        </Form>
      </Modal>
    </>
  );
}
