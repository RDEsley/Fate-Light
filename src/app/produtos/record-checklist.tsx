"use client";

import { useRef, useState, type ReactNode } from "react";

import { Money } from "@/components/ui/money";
import { countLabel } from "@/lib/text/count-label";

export type ChecklistItem = {
  amount: number | string | null;
  field: "chargeId" | "domainId" | "expenseId";
  id: string;
  note: string;
  title: string;
};

/** Lista de registros com caixa de seleção, "marcar todos" e a contagem junto do botão. */
export function RecordChecklist({
  children,
  items,
  label,
}: {
  /** Ações do formulário, mostradas ao lado da contagem. */
  children: ReactNode;
  items: ChecklistItem[];
  label: string;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const listRef = useRef<HTMLFieldSetElement>(null);
  const all = chosen.size === items.length;
  return (
    <>
      <fieldset className="record-checklist" ref={listRef}>
        <legend className="sr-only">{label}</legend>
        {items.map((item) => (
          <label className="record-checklist__item" key={`${item.field}-${item.id}`}>
            <input
              checked={chosen.has(item.id)}
              name={item.field}
              onChange={(event) => {
                const next = new Set(chosen);
                if (event.target.checked) next.add(item.id);
                else next.delete(item.id);
                setChosen(next);
              }}
              type="checkbox"
              value={item.id}
            />
            <span className="record-checklist__text">
              <strong>{item.title}</strong>
              <small>{item.note}</small>
            </span>
            {item.amount === null ? null : <Money value={item.amount} />}
          </label>
        ))}
      </fieldset>
      <div className="record-checklist__footer">
        <button
          className="service-action"
          onClick={() => setChosen(all ? new Set() : new Set(items.map((item) => item.id)))}
          type="button"
        >
          {all ? "Desmarcar todos" : "Marcar todos"}
        </button>
        <span aria-live="polite" className="text-muted text-xs">
          {countLabel(chosen.size, "selecionado", "selecionados")}
        </span>
        <div className="record-checklist__actions">{children}</div>
      </div>
    </>
  );
}
