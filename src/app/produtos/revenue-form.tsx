"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions, TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { DateField } from "@/components/ui/form-controls";
import { FormMore } from "@/components/ui/form-panel";
import { MoneyField } from "@/components/ui/money-field";
import { SelectField } from "@/components/ui/select-field";
import { monthName, monthOf, shiftMonth } from "@/features/products/product";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { registerProductRevenue } from "./actions";

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Valor, data e produto; o resto é opcional. O recebimento já nasce pago. */
export function RevenueForm({
  month,
  productId,
  products,
  today,
}: {
  /** Mês pedido por um lembrete, em "AAAA-MM". */
  month?: string;
  productId?: string;
  products: { id: string; name: string }[];
  today: string;
}) {
  const [state, formAction] = useActionState(registerProductRevenue, initialActionState);
  const sent = submittedValues(state);
  const [paidOn, setPaidOn] = useState(sent.text("paidOn"));
  const current = monthOf(today);
  // Receita costuma ser do mês em que caiu ou de um dos anteriores.
  const months = Array.from({ length: 13 }, (_, index) => shiftMonth(current, -index).slice(0, 7));
  if (month && !months.includes(month)) months.push(month);
  const options = [
    {
      label: paidOn ? `O do recebimento (${monthName(monthOf(paidOn))})` : "O do recebimento",
      value: "",
    },
    ...months.map((value) => ({ label: capitalize(monthName(`${value}-01`)), value })),
  ];

  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <div className="form-grid sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]">
        {productId ? (
          <input name="productId" type="hidden" value={productId} />
        ) : (
          <SelectField
            defaultValue={sent.text("productId", products[0]?.id ?? "")}
            label="Produto"
            name="productId"
            options={products.map(({ id, name }) => ({ label: name, value: id }))}
          />
        )}
        <MoneyField
          defaultValue={sent.text("amount")}
          label="Valor recebido"
          name="amount"
          required
        />
        <DateField
          defaultValue={sent.text("paidOn")}
          label="Data do recebimento"
          name="paidOn"
          onValueChange={(value) => setPaidOn(value ?? "")}
          required
        />
        <SelectField
          defaultValue={sent.text("month", month ?? "")}
          hint="De que mês é esta receita. A evolução do produto usa o mês de referência; o caixa usa a data do recebimento."
          label="Mês de referência"
          name="month"
          optional
          options={options}
        />
      </div>
      <FormMore description="Forma de pagamento e observação" title="Mais detalhes">
        <div className="form-grid sm:grid-cols-2">
          <TextField
            defaultValue={sent.text("paymentMethod")}
            label="Forma de pagamento"
            maxLength={80}
            name="paymentMethod"
            optional
            placeholder="Ex.: Pix"
          />
          <TextField
            defaultValue={sent.text("notes")}
            label="Observação"
            maxLength={5000}
            name="notes"
            optional
          />
        </div>
      </FormMore>
      <FormActions>
        <SubmitButton idleLabel="Registrar recebimento" />
      </FormActions>
    </Form>
  );
}
