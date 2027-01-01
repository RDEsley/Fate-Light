"use client";

import { useState } from "react";

import { MoneyField } from "@/components/ui/money-field";
import { formatCurrency } from "@/features/mvp/format";
import { monthsToTarget, recommend, type PlanInput } from "@/features/planning/recommend";

import { AllocationBar } from "./allocation-bar";

const money = (cents: number) => formatCurrency(cents / 100);

/** "E se…": usa as mesmas regras da sugestão e não grava nada. */
export function Simulator({ input }: { input: PlanInput }) {
  const [income, setIncome] = useState<number | null>(null);
  const [monthly, setMonthly] = useState<number | null>(null);
  const suggestion = recommend({ ...input, amountCents: input.amountCents + (income ?? 0) });
  const reserve = input.destinations.find((item) => item.kind === "reserve" && item.active);
  const targets = [
    ...(reserve && suggestion.reserveTargetCents
      ? [{ held: reserve.heldCents, name: reserve.name, target: suggestion.reserveTargetCents }]
      : []),
    ...input.destinations
      .filter((item) => item.kind === "goal" && item.active)
      .map((item) => ({ held: item.heldCents, name: item.name, target: item.targetCents ?? 0 })),
  ].filter((item) => item.held < item.target);

  return (
    <div className="planning-simulator">
      <section>
        <MoneyField
          cents={income}
          label="E se eu receber…"
          name="simulatedIncome"
          onCentsChange={setIncome}
        />
        <div aria-live="polite">
          {income ? (
            <>
              <AllocationBar parts={suggestion.rows} />
              <ul className="planning-lines">
                {suggestion.rows
                  .filter((row) => row.cents > 0)
                  .map((row) => (
                    <li key={row.id}>
                      <span className="money-dot" data-kind={row.kind} />
                      <span>{row.name}</span>
                      <strong data-financial-value>{money(row.cents)}</strong>
                    </li>
                  ))}
              </ul>
              {suggestion.missingCents ? (
                <p className="planning-note">
                  Ainda faltariam {money(suggestion.missingCents)} para as contas.
                </p>
              ) : null}
            </>
          ) : (
            <p className="planning-note">
              Veja como ficaria a divisão somando esse valor ao que você tem.
            </p>
          )}
        </div>
      </section>
      <section>
        <MoneyField
          cents={monthly}
          label="E se eu guardar por mês…"
          name="simulatedMonthly"
          onCentsChange={setMonthly}
        />
        <div aria-live="polite">
          {monthly && targets.length ? (
            <ul className="planning-lines">
              {targets.map((item) => {
                const months = monthsToTarget(item.held, item.target, monthly);
                return (
                  <li key={item.name}>
                    <span>{item.name}</span>
                    <strong>
                      {months} {months === 1 ? "mês" : "meses"}
                    </strong>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="planning-note">
              {targets.length
                ? "Veja em quanto tempo cada meta seria alcançada com esse valor só para ela."
                : "Nenhuma meta em aberto. Crie um objetivo para simular o prazo."}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
