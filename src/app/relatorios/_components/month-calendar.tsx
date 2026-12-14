"use client";

import { useState } from "react";

import { Icon } from "@/components/ui/icon";
import type { ClientMonths, MonthAvailability } from "@/features/reports/month-availability";
import { periodFor, periodLabel } from "@/features/reports/periods";
import { reportStatusInfo } from "@/features/reports/status";

const monthNames = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];
function monthStart(year: number, index: number) {
  return `${year.toString().padStart(4, "0")}-${(index + 1).toString().padStart(2, "0")}-01`;
}

/** Situação curta do mês, para a marca na célula e o nome acessível. */
export function monthStateLabel(month: MonthAvailability) {
  if (month.status) return reportStatusInfo[month.status].label;
  return "Números importados";
}

/**
 * Calendário só de mês e ano. Mostra o ano inteiro, mas só deixa escolher o mês que tem
 * números ou relatório: um mês vazio não vira relatório, então nem parece uma opção. As setas
 * pulam apenas entre os anos que têm algo.
 */
export function MonthCalendar({
  labelledBy,
  months,
  onChange,
  value,
}: {
  labelledBy: string;
  months: ClientMonths;
  onChange: (start: string) => void;
  value: string | null;
}) {
  const years = [...new Set(Object.keys(months).map((start) => Number(start.slice(0, 4))))].sort(
    (a, b) => a - b,
  );
  const [year, setYear] = useState(() =>
    value ? Number(value.slice(0, 4)) : (years.at(-1) ?? new Date().getFullYear()),
  );
  const yearIndex = years.indexOf(year);
  const previousYear = yearIndex > 0 ? years[yearIndex - 1] : null;
  const nextYear = yearIndex >= 0 && yearIndex < years.length - 1 ? years[yearIndex + 1] : null;

  return (
    <div aria-labelledby={labelledBy} className="month-calendar" role="group">
      <div className="month-calendar__header">
        <button
          aria-label={previousYear ? `Ver ${previousYear}` : "Sem meses em anos anteriores"}
          disabled={previousYear === null}
          onClick={() => previousYear !== null && setYear(previousYear)}
          type="button"
        >
          <Icon className="size-4 rotate-90" name="arrow-down" />
        </button>
        <strong aria-live="polite">{year}</strong>
        <button
          aria-label={nextYear ? `Ver ${nextYear}` : "Sem meses em anos seguintes"}
          disabled={nextYear === null}
          onClick={() => nextYear !== null && setYear(nextYear)}
          type="button"
        >
          <Icon className="size-4 -rotate-90" name="arrow-down" />
        </button>
      </div>
      <div className="month-calendar__grid">
        {monthNames.map((name, index) => {
          const start = monthStart(year, index);
          const month = months[start];
          if (!month) {
            // Mês sem nada: aparece apagado para o calendário não perder a forma, mas sai do
            // Tab e do leitor de tela, que só anunciam o que dá para escolher.
            return (
              <span aria-hidden="true" className="month-calendar__empty" key={start}>
                {name}
              </span>
            );
          }
          const state = monthStateLabel(month);
          return (
            <button
              aria-label={`${periodLabel(periodFor(month.kind, month.start))}, ${state}`}
              aria-pressed={value === start}
              className="month-calendar__month"
              data-state={month.status ?? "metrics"}
              key={start}
              onClick={() => onChange(start)}
              type="button"
            >
              <span>{name}</span>
              <span aria-hidden="true" className="month-calendar__dot" />
            </button>
          );
        })}
      </div>
      <ul aria-hidden="true" className="month-calendar__legend">
        <li data-state="metrics">Só números</li>
        <li data-state="draft">Rascunho</li>
        <li data-state="reviewed">Revisado</li>
        <li data-state="sent">Enviado</li>
      </ul>
    </div>
  );
}
