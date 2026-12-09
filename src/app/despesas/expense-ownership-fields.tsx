"use client";

import { useState } from "react";

import { classNames, TextField, ToggleCard } from "@/components/ui/field";
import { FieldHint } from "@/components/ui/field-hint";
import { SelectField } from "@/components/ui/select-field";
import { expenseScopeOptions } from "@/features/mvp/expense-scope";

/**
 * Natureza do custo, quem reembolsa e se saiu da conta da empresa, iguais na criação e na edição.
 * A natureza só informa; o que conta no painel é a conta de onde o dinheiro saiu (ADR-0037).
 */
export function ExpenseScopeFields({
  className,
  defaultPaidByCompany = true,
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
        hint="Informativo: separa gastos pessoais e repasses nos detalhes e no painel. O resultado conta o que saiu da conta da empresa."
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
      {/* Custo da empresa sempre sai da conta dela; a pergunta só cabe em pessoal e repasse.
          Rótulo em cima e chave na altura do campo, para alinhar com o seletor ao lado. */}
      {scope !== "company" ? (
        <div className={classNames("field", className)}>
          <div className="field__head">
            <span className="field__label">Pagamento</span>
            <FieldHint>
              Ligado, entra em despesas pagas e no resultado do painel. Desligue quando foi pago com
              dinheiro próprio ou de outra pessoa.
            </FieldHint>
          </div>
          <ToggleCard
            className="toggle-card--inline"
            defaultChecked={defaultPaidByCompany}
            name="paidByCompany"
            title="Saiu da conta da empresa"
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
