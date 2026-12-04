"use client";

import { Fragment, type KeyboardEvent, type ReactNode } from "react";

const weekdays = [
  ["Dom", "Domingo"],
  ["Seg", "Segunda-feira"],
  ["Ter", "Terça-feira"],
  ["Qua", "Quarta-feira"],
  ["Qui", "Quinta-feira"],
  ["Sex", "Sexta-feira"],
  ["Sáb", "Sábado"],
] as const;

/** Semanas do mês, de domingo a sábado, com `null` nas casas fora do mês. */
export function calendarWeeks(year: number, month: number) {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const slots = Array.from({ length: Math.ceil((firstWeekday + daysInMonth) / 7) * 7 }, (_, i) => {
    const day = i - firstWeekday + 1;
    return day >= 1 && day <= daysInMonth ? day : null;
  });
  return Array.from({ length: slots.length / 7 }, (_, week) => slots.slice(week * 7, week * 7 + 7));
}

const dayLabelFormat = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  year: "numeric",
});

/**
 * Nome acessível do dia, como "5 de dezembro de 2026". Começa pelo número visível no botão:
 * com "05/12/2026" o comando de voz "clicar 5" não achava o dia (WCAG 2.5.3).
 */
export function calendarDayLabel(iso: string) {
  return dayLabelFormat.format(new Date(`${iso}T00:00:00.000Z`));
}

const arrowOffsets: Record<string, number> = {
  ArrowDown: 7,
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
};

/**
 * Setas movem o foco entre os dias, como o leitor de tela espera de uma grade. O limite é
 * o mês aberto: trocar de mês continua nos botões do cabeçalho.
 */
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const days = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="gridcell"]'),
  ];
  const current = days.indexOf(event.target as HTMLButtonElement);
  if (current < 0) return;
  const target =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? days.length - 1
        : arrowOffsets[event.key] === undefined
          ? null
          : current + arrowOffsets[event.key];
  if (target === null) return;
  event.preventDefault();
  days[Math.min(Math.max(target, 0), days.length - 1)]?.focus();
}

/**
 * Grade do calendário com a estrutura que a ARIA exige: linhas (`row`) com cabeçalhos de
 * coluna e células. Sem as linhas, leitores de tela não navegavam pela grade e o axe
 * acusava `aria-required-children`.
 */
export function CalendarGrid({
  label,
  month,
  onPointerLeave,
  renderDay,
  year,
}: {
  label: string;
  month: number;
  onPointerLeave?: () => void;
  /** Deve devolver um `button` com `role="gridcell"`. */
  renderDay: (day: number) => ReactNode;
  year: number;
}) {
  return (
    <span
      aria-label={label}
      className="date-calendar__grid"
      onKeyDown={moveFocus}
      onPointerLeave={onPointerLeave}
      role="grid"
    >
      <span className="date-calendar__row" role="row">
        {weekdays.map(([short, full]) => (
          <span
            aria-label={full}
            className="date-calendar__weekday"
            key={short}
            role="columnheader"
          >
            {short}
          </span>
        ))}
      </span>
      {calendarWeeks(year, month).map((week, weekIndex) => (
        <span className="date-calendar__row" key={weekIndex} role="row">
          {week.map((day, index) =>
            day ? (
              <Fragment key={day}>{renderDay(day)}</Fragment>
            ) : (
              <span key={`empty-${index}`} role="gridcell" />
            ),
          )}
        </span>
      ))}
    </span>
  );
}
