"use client";

import { useState } from "react";

import { ChoiceChips } from "@/components/ui/choice-chips";
import { TextField } from "@/components/ui/field";
import { MoneyField } from "@/components/ui/money-field";
import { formatCurrency } from "@/features/mvp/format";
import { centsToCanonical } from "@/features/mvp/money";
import {
  outsideSourceOptions,
  paidFromOptions,
  type OutsideSource,
  type PaidFrom,
} from "@/features/mvp/payment-source";

/**
 * "De onde saiu o dinheiro?" na baixa da despesa (ADR-0041). Começa no que a despesa já diz
 * (quase sempre a conta da empresa) e só mostra os campos extras quando a resposta pede.
 */
export function PaymentSourceFields({
  amountCents,
  paidByCompany,
}: {
  amountCents: number;
  paidByCompany: boolean;
}) {
  const [paidFrom, setPaidFrom] = useState<PaidFrom>(paidByCompany ? "company" : "outside");
  const [source, setSource] = useState<OutsideSource>("personal");
  const [companyCents, setCompanyCents] = useState<number | null>(null);
  const outside = paidFrom !== "company";
  const outsideCents =
    paidFrom === "split" && companyCents !== null ? Math.max(0, amountCents - companyCents) : null;

  return (
    <fieldset className="payment-source grid gap-3">
      <legend className="sr-only">De onde saiu o dinheiro</legend>
      <ChoiceChips
        defaultValue={paidFrom}
        label="De onde saiu o dinheiro?"
        name="paidFrom"
        onValueChange={(value) => setPaidFrom(value as PaidFrom)}
        options={[...paidFromOptions]}
      />
      {paidFrom === "split" ? (
        <MoneyField
          help={
            outsideCents !== null
              ? `${formatCurrency(Number(centsToCanonical(outsideCents)))} saem por fora`
              : `Do total de ${formatCurrency(Number(centsToCanonical(amountCents)))}`
          }
          label="Quanto saiu da conta da empresa"
          name="companyAmount"
          onCentsChange={setCompanyCents}
          required
        />
      ) : null}
      {outside ? (
        <>
          <ChoiceChips
            defaultValue={source}
            label={paidFrom === "split" ? "E o resto veio de" : "O dinheiro veio de"}
            name="outsideSource"
            onValueChange={(value) => setSource(value as OutsideSource)}
            options={[...outsideSourceOptions]}
          />
          {source !== "personal" ? (
            <TextField
              hint={
                source === "loan"
                  ? "Quem emprestou. Aparece no extrato como dívida a acompanhar."
                  : "Quem pagou essa parte por você."
              }
              label={source === "loan" ? "Emprestado por" : "Pago por"}
              maxLength={120}
              minLength={2}
              name="outsidePayer"
              required
            />
          ) : null}
          <p className="text-muted text-xs">
            {paidFrom === "split"
              ? "Só a parte da empresa entra nas despesas pagas e no resultado."
              : "Fica registrada, mas não entra nas despesas pagas nem no resultado da empresa."}
          </p>
        </>
      ) : null}
    </fieldset>
  );
}
