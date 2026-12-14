import { addDays, formatDatePtBr } from "@/features/mvp/format";

/** Mês civil ou semana de segunda a domingo. A linha de base tem intervalo livre. */
export type ReportPeriodKind = "month" | "week";
export type ReportPeriod = { end: string; kind: ReportPeriodKind; start: string };

const isoDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(date: string) {
  const match = isoDatePattern.exec(date);
  if (!match) throw new Error(`Data inválida: ${date}`);
  return { day: Number(match[3]), month: Number(match[2]), year: Number(match[1]) };
}

function iso(year: number, month: number, day: number) {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Primeiro dia do mês da data. */
export function monthStartOf(date: string) {
  const { month, year } = parts(date);
  return iso(year, month, 1);
}

/** Soma meses a uma data que é início de mês (o dia 1 nunca transborda). */
export function addMonths(monthStart: string, months: number) {
  const { month, year } = parts(monthStart);
  const index = year * 12 + (month - 1) + months;
  return iso(Math.floor(index / 12), (index % 12) + 1, 1);
}

/** Dia do mês limitado ao tamanho do mês: "dia 31" em fevereiro cai no último dia (ADR-0027). */
export function clampedDayOf(monthStart: string, day: number) {
  const { month, year } = parts(monthStart);
  return iso(year, month, Math.min(day, daysInMonth(year, month)));
}

/** 1 = segunda ... 7 = domingo, como no ISO 8601 e na coluna `reminder_weekday`. */
export function isoWeekday(date: string) {
  const { day, month, year } = parts(date);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** Segunda-feira da semana da data. */
export function weekStartOf(date: string) {
  return addDays(date, 1 - isoWeekday(date));
}

export function monthPeriod(date: string): ReportPeriod {
  const start = monthStartOf(date);
  return { end: addDays(addMonths(start, 1), -1), kind: "month", start };
}

export function weekPeriod(date: string): ReportPeriod {
  const start = weekStartOf(date);
  return { end: addDays(start, 6), kind: "week", start };
}

export function periodFor(kind: ReportPeriodKind, start: string): ReportPeriod {
  return kind === "month" ? monthPeriod(start) : weekPeriod(start);
}

/** Período anterior do mesmo tipo. */
export function previousPeriod(period: ReportPeriod): ReportPeriod {
  return period.kind === "month"
    ? monthPeriod(addMonths(period.start, -1))
    : weekPeriod(addDays(period.start, -7));
}

/** O período começa onde deveria (dia 1 ou segunda-feira)? */
export function isAlignedPeriodStart(kind: ReportPeriodKind, start: string) {
  if (!isoDatePattern.test(start)) return false;
  return kind === "month" ? parts(start).day === 1 : isoWeekday(start) === 1;
}

const monthNames = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "novembro de 2026" ou "semana de 02/11/2026 a 08/11/2026". */
export function periodLabel(period: Pick<ReportPeriod, "end" | "kind" | "start">) {
  if (period.kind === "month") {
    const { month, year } = parts(period.start);
    return `${monthNames[month - 1]} de ${year}`;
  }
  return `semana de ${formatDatePtBr(period.start)} a ${formatDatePtBr(period.end)}`;
}

/** "Novembro de 2026": para início de linha ou título. `capitalize` do CSS subiria o "De". */
export function periodTitle(period: Pick<ReportPeriod, "end" | "kind" | "start">) {
  const label = periodLabel(period);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** "nov/26": cabe embaixo de uma barra estreita no celular. */
export function shortMonthLabel(monthStart: string) {
  const { month, year } = parts(monthStart);
  return `${monthNames[month - 1].slice(0, 3)}/${String(year).slice(2)}`;
}

/** Nome do mês sozinho, para títulos como "Relatório de novembro". */
export function monthName(monthStart: string) {
  return monthNames[parts(monthStart).month - 1];
}
