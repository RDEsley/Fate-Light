"use client";

import { correctChargePaymentDate, correctExpensePaymentDate } from "@/app/_actions/mvp";
import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { DateField } from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";

const corrections = {
  charge: {
    action: correctChargePaymentDate,
    hint: "Só a data muda: valor, forma de pagamento e vencimento continuam iguais. Datas futuras não são aceitas.",
    returnTo: "/cobrancas",
  },
  expense: {
    action: correctExpensePaymentDate,
    hint: "Só a data muda: valor, forma de pagamento, vencimento e série mensal continuam iguais. Datas futuras não são aceitas.",
    returnTo: "/despesas",
  },
} as const;

/**
 * Corrige o dia do pagamento de uma cobrança ou despesa paga (ADR-0031), sem excluir e lançar
 * de novo. Recolhido por padrão: é correção eventual, não parte da rotina.
 */
export function PaymentDateCorrection({
  paidOn,
  record = "charge",
  recordId,
  returnTo,
}: {
  /** Data atual do pagamento, já no fuso do workspace. */
  paidOn: string;
  record?: keyof typeof corrections;
  recordId: string;
  returnTo?: string;
}) {
  const correction = corrections[record];
  return (
    <details className="delay-reason-disclosure delay-reason-disclosure--neutral">
      <summary>
        <Icon className="size-4" name="calendar" />
        <span className="flex-1">Corrigir data do pagamento</span>
        <Icon className="delay-reason-disclosure__chevron size-4" name="chevron-down" />
      </summary>
      <Form action={correction.action} className="mt-3 grid gap-4">
        <input name="id" type="hidden" value={recordId} />
        <input name="returnTo" type="hidden" value={returnTo ?? correction.returnTo} />
        <DateField
          defaultValue={paidOn}
          hint={correction.hint}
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
