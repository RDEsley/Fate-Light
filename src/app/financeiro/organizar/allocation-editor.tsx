"use client";

import { useActionState, useId, useRef, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { Form } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { MoneyField } from "@/components/ui/money-field";
import { formatCurrency } from "@/features/mvp/format";
import { percentOf, rebalance, remainingCents, shareCents } from "@/features/planning/allocation";
import { recommend, type PlanInput, type SuggestionRow } from "@/features/planning/recommend";
import { initialActionState } from "@/lib/forms/action-state";

import { confirmDistribution } from "../actions";
import { AllocationBar } from "../allocation-bar";

type Step = "adjust" | "amount" | "confirm" | "suggestion";
type Row = SuggestionRow & { locked: boolean; weight: number };

const money = (cents: number) => formatCurrency(cents / 100);

const steps: { id: Step; label: string }[] = [
  { id: "amount", label: "Valor" },
  { id: "suggestion", label: "Sugestão" },
  { id: "adjust", label: "Ajuste" },
  { id: "confirm", label: "Confirmar" },
];

function suggestedRows(input: PlanInput, amountCents: number): Row[] {
  return recommend({ ...input, amountCents }).rows.map((row) => ({
    ...row,
    locked: false,
    weight: row.cents,
  }));
}

/**
 * Valor → sugestão → ajuste → confirmação. No celular é uma etapa por vez; em tela larga a
 * sugestão e o ajuste ficam lado a lado. Editar um destino o trava, e os soltos se rearranjam.
 */
export function AllocationEditor({
  availableCents,
  initialCents,
  input,
  requestId,
}: {
  availableCents: number;
  initialCents: number;
  input: PlanInput;
  requestId: string;
}) {
  const [request] = useState(requestId);
  const [state, formAction] = useActionState(confirmDistribution, initialActionState);
  const [step, setStep] = useState<Step>("amount");
  const [total, setTotal] = useState(initialCents);
  const [rows, setRows] = useState<Row[]>(() => suggestedRows(input, initialCents));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const suggestion = recommend({ ...input, amountCents: total });
  const remaining = remainingCents(total, rows);
  const overAvailable = total > availableCents;
  const chosen = rows.filter((row) => row.id !== "free" && row.cents > 0);

  const go = (next: Step) => {
    setStep(next);
    // O foco acompanha a etapa, para teclado e leitor de tela não ficarem na anterior.
    requestAnimationFrame(() => headingRef.current?.focus());
  };
  const changeTotal = (cents: number | null) => {
    setTotal(cents ?? 0);
    setRows(suggestedRows(input, cents ?? 0));
  };
  const change = (id: string, cents: number) =>
    setRows((current) =>
      rebalance(
        total,
        current.map((row) => (row.id === id ? { ...row, cents, locked: true } : row)),
      ),
    );
  const toggleLock = (id: string) =>
    setRows((current) =>
      rebalance(
        total,
        current.map((row) => (row.id === id ? { ...row, locked: !row.locked } : row)),
      ),
    );

  const status =
    remaining > 0
      ? `Falta distribuir ${money(remaining)}`
      : remaining < 0
        ? `Passou ${money(-remaining)}`
        : "Tudo distribuído";
  const index = steps.findIndex((item) => item.id === step);

  return (
    <div className="allocation" data-step={step}>
      <ol aria-label="Etapas" className="allocation__steps">
        {steps.map((item, position) => (
          <li
            aria-current={item.id === step ? "step" : undefined}
            data-done={position < index}
            data-step={item.id}
            key={item.id}
          >
            {item.label}
          </li>
        ))}
      </ol>

      {step === "amount" ? (
        <section className="panel-card allocation__amount">
          <h2 ref={headingRef} tabIndex={-1}>
            Quanto você quer separar?
          </h2>
          <MoneyField
            cents={total}
            label="Valor a separar"
            name="total"
            onCentsChange={changeTotal}
          />
          <p className="planning-note" data-over={overAvailable}>
            {overAvailable
              ? `Passa do disponível: você tem ${money(availableCents)}.`
              : `Disponível agora: ${money(availableCents)}. Pode separar só uma parte.`}
          </p>
          <div className="allocation__nav">
            <button
              className="button button--primary"
              disabled={!total || overAvailable}
              onClick={() => go("suggestion")}
              type="button"
            >
              Ver sugestão
            </button>
          </div>
        </section>
      ) : null}

      {step === "suggestion" || step === "adjust" ? (
        <>
          <div className="allocation__summary">
            <div>
              <span>Separando</span>
              <strong data-financial-value>{money(total)}</strong>
            </div>
            <p aria-live="polite" data-tone={remaining < 0 ? "over" : remaining ? "left" : "ok"}>
              {status}
            </p>
            <AllocationBar parts={rows} />
          </div>
          {suggestion.missingCents ? (
            <p className="feedback-banner feedback-banner--warning" role="status">
              Este valor não cobre as contas do período: faltam {money(suggestion.missingCents)}.
              Por isso não há sugestão de guardar nem investir agora.
            </p>
          ) : null}
          <div className="allocation__columns">
            <section className="panel-card allocation__suggestion">
              <h2 ref={step === "suggestion" ? headingRef : undefined} tabIndex={-1}>
                Nossa sugestão
              </h2>
              <ul>
                {suggestion.rows.map((row) => (
                  <li data-empty={row.cents === 0} key={row.id}>
                    <span className="money-dot" data-kind={row.kind} />
                    <div>
                      <strong>{row.name}</strong>
                      {row.reasons.map((reason) => (
                        <p key={reason}>{reason}</p>
                      ))}
                    </div>
                    <span className="allocation__value">
                      <strong data-financial-value>{money(row.cents)}</strong>
                      <small>{row.percent}%</small>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="panel-card allocation__adjust">
              <div className="allocation__adjust-head">
                <h2 ref={step === "adjust" ? headingRef : undefined} tabIndex={-1}>
                  Seu ajuste
                </h2>
                <button
                  className="button button--ghost button--small"
                  onClick={() => setRows(suggestedRows(input, total))}
                  type="button"
                >
                  <Icon className="size-4" name="refresh" /> Voltar à sugestão
                </button>
              </div>
              <ul>
                {rows.map((row) => (
                  <AdjustRow
                    key={row.id}
                    onChange={(cents) => change(row.id, cents)}
                    onToggleLock={() => toggleLock(row.id)}
                    row={row}
                    total={total}
                  />
                ))}
              </ul>
            </section>
          </div>
          <div className="allocation__nav allocation__nav--sticky">
            <button
              className="button button--ghost"
              onClick={() => go(step === "adjust" ? "suggestion" : "amount")}
              type="button"
            >
              Voltar
            </button>
            <button
              className="button button--secondary allocation__to-adjust"
              onClick={() => go("adjust")}
              type="button"
            >
              Ajustar
            </button>
            <button
              className="button button--primary"
              disabled={remaining !== 0 || !chosen.length}
              onClick={() => go("confirm")}
              type="button"
            >
              Conferir
            </button>
          </div>
        </>
      ) : null}

      {step === "confirm" ? (
        <section className="panel-card allocation__confirm">
          <h2 ref={headingRef} tabIndex={-1}>
            Confira antes de separar
          </h2>
          <AllocationBar parts={rows} />
          <ul className="planning-lines">
            {rows
              .filter((row) => row.cents > 0)
              .map((row) => (
                <li key={row.id}>
                  <span className="money-dot" data-kind={row.kind} />
                  <span>{row.name}</span>
                  <strong data-financial-value>{money(row.cents)}</strong>
                </li>
              ))}
            <li className="planning-lines__total">
              <span>Total</span>
              <strong data-financial-value>{money(total)}</strong>
            </li>
          </ul>
          <p className="planning-note">
            Nada é pago nem transferido por aqui. As contas ficam na lista do Planejamento para você
            pagar uma a uma, e o dinheiro continua onde está até você mover no seu banco.
          </p>
          <Form action={formAction} state={state}>
            <input name="requestId" type="hidden" value={request} />
            <input name="total" type="hidden" value={(total / 100).toFixed(2)} />
            <input
              name="items"
              type="hidden"
              value={JSON.stringify(chosen.map(({ cents, id }) => ({ cents, id })))}
            />
            <div className="allocation__nav">
              <button className="button button--ghost" onClick={() => go("adjust")} type="button">
                Voltar
              </button>
              <SubmitButton idleLabel="Confirmar separação" pendingLabel="Separando…" />
            </div>
          </Form>
        </section>
      ) : null}
    </div>
  );
}

function AdjustRow({
  onChange,
  onToggleLock,
  row,
  total,
}: {
  onChange: (cents: number) => void;
  onToggleLock: () => void;
  row: Row;
  total: number;
}) {
  const id = useId();
  const percent = percentOf(row.cents, total);
  const setPercent = (value: number) =>
    onChange(shareCents(total, Math.min(Math.max(Math.trunc(value) || 0, 0), 100), 100));
  return (
    <li className="adjust-row" data-locked={row.locked}>
      <div className="adjust-row__head">
        <span className="money-dot" data-kind={row.kind} />
        <strong>{row.name}</strong>
        <button
          aria-label={`Travar ${row.name}`}
          aria-pressed={row.locked}
          className="adjust-row__lock"
          onClick={onToggleLock}
          type="button"
        >
          {row.locked ? <Icon className="size-3.5" name="check" /> : null} Travar
        </button>
      </div>
      <div className="adjust-row__fields">
        <MoneyField
          cents={row.cents}
          label={`Valor para ${row.name}`}
          name={`cents-${row.id}`}
          onCentsChange={(cents) => onChange(cents ?? 0)}
        />
        <label className="adjust-row__percent" htmlFor={`${id}-percent`}>
          <span className="sr-only">Percentual para {row.name}</span>
          <input
            id={`${id}-percent`}
            inputMode="numeric"
            maxLength={3}
            onChange={(event) => setPercent(Number(event.target.value.replace(/\D/g, "")))}
            type="text"
            value={percent}
          />
          <span aria-hidden="true">%</span>
        </label>
      </div>
      <input
        aria-label={`Controle de ${row.name}`}
        aria-valuetext={`${percent}%, ${money(row.cents)}`}
        className="adjust-row__slider"
        data-kind={row.kind}
        max={100}
        min={0}
        onChange={(event) => setPercent(Number(event.target.value))}
        type="range"
        value={percent}
      />
    </li>
  );
}
