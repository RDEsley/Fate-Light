"use client";

import { useState } from "react";

import { markChargePaid } from "@/app/_actions/mvp";
import { SubmitButton } from "@/app/_components/submit-button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { TextField } from "@/components/ui/field";
import { FileField } from "@/components/ui/file-field";
import { Form } from "@/components/ui/form";
import { FormMore } from "@/components/ui/form-panel";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { MoneyField } from "@/components/ui/money-field";
import { SelectField } from "@/components/ui/select-field";
import { maxFiscalDocumentBytes } from "@/features/documents/fiscal-document";
import { additionalNatureOptions } from "@/features/mvp/additional-fee";
import { paymentMethodOptions } from "@/features/mvp/payment-methods";

import { PaymentDateField } from "./payment-date-field";

/**
 * Baixa de uma cobrança a partir da linha da lista. A forma de pagamento é confirmada em
 * um diálogo curto: a linha fica compacta e nenhum pagamento é registrado com um palpite
 * que o usuário não viu. O comprovante é opcional e segue junto com a baixa.
 */
export function SettleChargeButton({
  amountLabel,
  chargeId,
  description,
  returnTo,
}: {
  amountLabel: string;
  chargeId: string;
  description: string;
  returnTo: string;
}) {
  const [open, setOpen] = useState(false);
  const [extraCents, setExtraCents] = useState(0);
  const close = () => setOpen(false);

  return (
    <>
      <button
        aria-label={`Receber ${description}`}
        className="button button--primary button--small"
        onClick={() => setOpen(true)}
        type="button"
      >
        Receber
      </button>
      <Modal
        description={`${amountLabel} · confirme como o pagamento chegou.`}
        icon="wallet"
        onClose={close}
        open={open}
        title={`Receber ${description}`}
      >
        <Form action={markChargePaid} className="grid gap-4">
          <input name="id" type="hidden" value={chargeId} />
          <input name="returnTo" type="hidden" value={returnTo} />
          <ChoiceChips
            defaultValue="Pix"
            label="Forma de pagamento"
            name="paymentMethod"
            options={paymentMethodOptions}
          />
          <PaymentDateField />
          <FileField
            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            help="PDF ou imagem de até 4 MB · acesso privado"
            label="Comprovante de pagamento"
            maxBytes={maxFiscalDocumentBytes}
            name="proof"
            optional
            tooLargeMessage="O comprovante ultrapassa o limite de 4 MB."
          />
          <FormMore
            description="Comissão, bônus ou outro extra pago junto"
            icon="wallet"
            title="Recebeu um valor a mais?"
          >
            <p className="helper-note" role="note">
              <Icon className="size-4" name="info" />
              <span>
                O extra entra como um lançamento à parte, já pago, ligado a esta cobrança. O valor
                da cobrança não muda.
              </span>
            </p>
            <div className="form-grid sm:grid-cols-2">
              <MoneyField
                label="Valor adicional"
                name="extraAmount"
                onCentsChange={(cents) => setExtraCents(cents ?? 0)}
                optional
              />
              {extraCents > 0 ? (
                <SelectField
                  defaultValue="revenue"
                  label="O valor adicional é"
                  name="extraNature"
                  options={additionalNatureOptions}
                />
              ) : (
                <input name="extraNature" type="hidden" value="revenue" />
              )}
            </div>
            {extraCents > 0 ? (
              <TextField
                hint="Aparece na lista de cobranças. Sem descrição, fica “Valor adicional recebido”."
                label="Descrição do valor adicional"
                maxLength={200}
                name="extraDescription"
                optional
                placeholder="Ex.: comissão por aumento de vendas"
              />
            ) : null}
          </FormMore>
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
