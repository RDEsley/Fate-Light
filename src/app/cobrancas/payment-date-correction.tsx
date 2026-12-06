"use client";

import { correctChargePaymentDate } from "@/app/_actions/mvp";
import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { DateField } from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";

/**
 * Corrige o dia do recebimento de uma cobrança paga (ADR-0031), sem excluir e lançar de novo.
 * Recolhido por padrão: é correção eventual, não parte da rotina.
 */
export function PaymentDateCorrection({
  chargeId,
  paidOn,
  returnTo = "/cobrancas",
}: {
  chargeId: string;
  /** Data atual do pagamento, já no fuso do workspace. */
  paidOn: string;
  returnTo?: string;
}) {
  return (
    <details className="delay-reason-disclosure delay-reason-disclosure--neutral">
      <summary>
        <Icon className="size-4" name="calendar" />
        <span className="flex-1">Corrigir data do pagamento</span>
        <Icon className="delay-reason-disclosure__chevron size-4" name="chevron-down" />
      </summary>
      <Form action={correctChargePaymentDate} className="mt-3 grid gap-4">
        <input name="id" type="hidden" value={chargeId} />
        <input name="returnTo" type="hidden" value={returnTo} />
        <DateField
          defaultValue={paidOn}
          hint="Só a data muda: valor, forma de pagamento e vencimento continuam iguais. Datas futuras não são aceitas."
          label="Data do pagamento"
          name="paidOn"
          required
        />
        <FormActions>
          <SubmitButton idleLabel="Salvar nova data" />
        </FormActions>
      </Form>
    </details>
  );
}
