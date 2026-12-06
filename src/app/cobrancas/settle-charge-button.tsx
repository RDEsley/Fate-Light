"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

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
import { PercentField } from "@/components/ui/percent-field";
import { SelectField } from "@/components/ui/select-field";
import { maxFiscalDocumentBytes } from "@/features/documents/fiscal-document";
import { additionalNatureOptions } from "@/features/mvp/additional-fee";
import { computePercentCommission, percentToHundredths } from "@/features/mvp/commission";
import { formatCurrency, formatPercent } from "@/features/mvp/format";
import { centsToCanonical } from "@/features/mvp/money";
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
  courtesy = false,
  description,
  returnTo,
}: {
  amountLabel: string;
  chargeId: string;
  /** Ciclo de R$ 0 (cortesia ou mês gratuito): não há pagamento a confirmar. */
  courtesy?: boolean;
  description: string;
  returnTo: string;
}) {
  const [open, setOpen] = useState(false);
  const [extraCents, setExtraCents] = useState(0);
  // Comissão costuma vir junto da mensalidade: "x% sobre o valor y". O percentual calcula o
  // extra na hora, para qualquer valor; o servidor recebe só o resultado, como no valor fixo.
  const [extraMode, setExtraMode] = useState<"fixed" | "percent">("fixed");
  const [baseCents, setBaseCents] = useState<number | null>(null);
  const [rate, setRate] = useState("");
  const rateHundredths = percentToHundredths(rate);
  const percentCents = computePercentCommission(baseCents, rateHundredths);
  const effectiveExtra = extraMode === "percent" ? (percentCents ?? 0) : extraCents;
  const percentDescription =
    percentCents && baseCents
      ? `Comissão de ${formatPercent(rateHundredths / 100)} sobre ${formatCurrency(baseCents / 100)}`
      : "";
  const close = () => setOpen(false);

  // Sem dinheiro envolvido, forma de pagamento e comprovante seriam perguntas vazias: um clique
  // registra o ciclo como cortesia, pela mesma baixa que avança a agenda do serviço.
  if (courtesy) {
    return (
      <Form action={markChargePaid}>
        <input name="id" type="hidden" value={chargeId} />
        <input name="returnTo" type="hidden" value={returnTo} />
        <input name="paymentMethod" type="hidden" value="Cortesia" />
        <CourtesySubmit description={description} />
      </Form>
    );
  }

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
            <div aria-label="Como informar o valor a mais" className="filter-pills" role="group">
              {(
                [
                  ["fixed", "Valor fixo"],
                  ["percent", "Percentual sobre um valor"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  aria-pressed={extraMode === mode}
                  key={mode}
                  onClick={() => setExtraMode(mode)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
            {extraMode === "fixed" ? (
              <MoneyField
                defaultValue={extraCents ? centsToCanonical(extraCents) : null}
                label="Valor adicional"
                name="extraAmount"
                onCentsChange={(cents) => setExtraCents(cents ?? 0)}
                optional
              />
            ) : (
              <>
                <div className="form-grid sm:grid-cols-2">
                  <MoneyField
                    hint="O valor sobre o qual a comissão é calculada, como as vendas ou a verba do mês."
                    label="Valor de referência"
                    name="extraBase"
                    onCentsChange={setBaseCents}
                  />
                  <PercentField label="Percentual" name="extraRate" onCanonicalChange={setRate} />
                </div>
                <input name="extraAmount" type="hidden" value={centsToCanonical(percentCents)} />
                <output aria-live="polite" className="price-summary">
                  <span className="price-summary__label">
                    <Icon className="size-4" name="receipt" /> Comissão
                  </span>
                  <strong className="tabular-nums">
                    {percentCents ? formatCurrency(percentCents / 100) : "—"}
                  </strong>
                </output>
              </>
            )}
            {effectiveExtra > 0 ? (
              <div className="form-grid sm:grid-cols-2">
                <SelectField
                  defaultValue="revenue"
                  label="O valor adicional é"
                  name="extraNature"
                  options={additionalNatureOptions}
                />
                <TextField
                  defaultValue={extraMode === "percent" ? percentDescription : ""}
                  hint="Aparece na lista de cobranças. Sem descrição, fica “Valor adicional recebido”."
                  key={extraMode === "percent" ? percentDescription : "fixed"}
                  label="Descrição do valor adicional"
                  maxLength={200}
                  name="extraDescription"
                  optional
                  placeholder="Ex.: comissão por aumento de vendas"
                />
              </div>
            ) : (
              <input name="extraNature" type="hidden" value="revenue" />
            )}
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

/** Botão próprio só para o nome acessível dizer qual ciclo é confirmado. */
function CourtesySubmit({ description }: { description: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      aria-busy={pending || undefined}
      aria-label={`Confirmar ciclo sem cobrança: ${description}`}
      className="button button--ghost button--small"
      disabled={pending}
      title="Ciclo de R$ 0: registra o ciclo como cortesia e segue a agenda do serviço."
      type="submit"
    >
      {pending ? "Confirmando…" : "Confirmar"}
    </button>
  );
}
