"use client";

import { useState } from "react";

import { classNames, TextField, ToggleCard } from "@/components/ui/field";
import { FieldHint } from "@/components/ui/field-hint";
import { SelectField } from "@/components/ui/select-field";
import { expenseScopeOptions } from "@/features/mvp/expense-scope";

/** Natureza do custo e quem reembolsa, iguais na criação e na edição (ADR-0036). */
export function ExpenseScopeFields({
  className,
  defaultPaidByCompany = false,
  defaultReimbursedBy,
  defaultScope,
}: {
  className?: string;
  defaultPaidByCompany?: boolean;
  defaultReimbursedBy: string;
  defaultScope: string;
}) {
  const [scope, setScope] = useState(defaultScope);

  return (
    <>
      <SelectField
        className={className}
        hint="Pessoal e repasse ficam na lista de despesas, mas fora do resultado da empresa."
        label="De quem é o custo"
        name="expenseScope"
        onValueChange={setScope}
        options={expenseScopeOptions}
        value={scope}
      />
      {scope === "third_party" ? (
        <TextField
          className={className}
          defaultValue={defaultReimbursedBy}
          label="Quem reembolsa"
          maxLength={120}
          minLength={2}
          name="reimbursedBy"
          placeholder="Nome de quem paga para você"
          required
        />
      ) : null}
      {/* Com rótulo em cima e a chave na altura do campo, para alinhar com o seletor ao lado. */}
      {scope === "personal" ? (
        <div className={classNames("field", className)}>
          <div className="field__head">
            <span className="field__label">Pagamento</span>
            <FieldHint>
              Saiu da conta da empresa: o painel mostra como retirada pessoal, sem mudar o lucro.
            </FieldHint>
          </div>
          <ToggleCard
            className="toggle-card--inline"
            defaultChecked={defaultPaidByCompany}
            name="paidByCompany"
            title="Paga pela conta da empresa"
          />
        </div>
      ) : null}
    </>
  );
}

export function AutoPayField({ defaultChecked }: { defaultChecked: boolean }) {
  return (
    <ToggleCard
      defaultChecked={defaultChecked}
      description="Débito automático: na manhã da data prevista o sistema marca como paga. Se o banco recusar, ajuste o lançamento."
      name="autoPay"
      title="Pagamento automático"
    />
  );
}
