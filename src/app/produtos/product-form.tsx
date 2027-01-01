"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions, TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { DateField } from "@/components/ui/form-controls";
import { FormMore } from "@/components/ui/form-panel";
import { IntegerField } from "@/components/ui/integer-field";
import { SelectField } from "@/components/ui/select-field";
import { productKinds } from "@/features/products/product";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { createProduct, updateProduct } from "./actions";

export type ProductValues = {
  id: string;
  kind: string;
  name: string;
  notes: string | null;
  payer: string | null;
  paymentDay: number | null;
  startedOn: string | null;
  url: string | null;
};

export function ProductForm({ product }: { product?: ProductValues }) {
  const [state, formAction] = useActionState(
    product ? updateProduct : createProduct,
    initialActionState,
  );
  const sent = submittedValues(state);
  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      {product ? <input name="id" type="hidden" value={product.id} /> : null}
      <div className="form-grid sm:grid-cols-2 lg:grid-cols-12">
        <TextField
          className="sm:col-span-2 lg:col-span-6"
          defaultValue={sent.text("name", product?.name ?? "")}
          label="Nome"
          maxLength={120}
          minLength={2}
          name="name"
          placeholder="Ex.: Sistema de agendamento"
          required
        />
        <SelectField
          className="lg:col-span-3"
          defaultValue={sent.text("kind", product?.kind ?? "system")}
          label="Tipo"
          name="kind"
          options={[...productKinds]}
        />
        <IntegerField
          className="lg:col-span-3"
          defaultValue={sent.text("paymentDay", String(product?.paymentDay ?? ""))}
          hint="Com o dia preenchido, um lembrete pede o registro da receita de cada mês. Ele nunca inventa valor."
          label="Dia em que costuma pagar"
          max={31}
          min={1}
          name="paymentDay"
          optional
          placeholder="Ex.: 10"
        />
      </div>
      <FormMore
        defaultOpen={Boolean(
          product?.url || product?.payer || product?.startedOn || product?.notes,
        )}
        description="Link, quem paga, início e observações"
        title="Mais detalhes"
      >
        <div className="form-grid sm:grid-cols-2">
          <TextField
            defaultValue={sent.text("url", product?.url ?? "")}
            label="Link"
            maxLength={300}
            name="url"
            optional
            placeholder="https://..."
          />
          <TextField
            defaultValue={sent.text("payer", product?.payer ?? "")}
            hint="Pessoa ou plataforma de onde o dinheiro chega, como uma loja de aplicativos."
            label="Quem paga"
            maxLength={120}
            name="payer"
            optional
          />
          <DateField
            defaultValue={sent.text("startedOn", product?.startedOn ?? "")}
            label="Início"
            name="startedOn"
            optional
          />
          <TextField
            className="sm:col-span-2"
            defaultValue={sent.text("notes", product?.notes ?? "")}
            label="Observações"
            maxLength={2000}
            multiline
            name="notes"
            optional
          />
        </div>
      </FormMore>
      <FormActions>
        <SubmitButton idleLabel={product ? "Salvar produto" : "Cadastrar produto"} />
      </FormActions>
    </Form>
  );
}
