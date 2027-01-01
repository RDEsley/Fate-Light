import { addDays, formatDatePtBr, parseDatePtBr } from "@/features/mvp/format";

/** Recorte de datas das listas de Cobranças e Despesas; uma das pontas pode ficar aberta. */
export type ListPeriod = {
  end: string | null;
  /**
   * Mês atual, o recorte com que as listas abrem. Nele, o que ficou pendente de meses anteriores
   * ou está sem data continua à vista: some da lista só o que é de outro mês.
   */
  month?: true;
  start: string | null;
};

function isoDate(value: string | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  return match ? parseDatePtBr(`${match[3]}/${match[2]}/${match[1]}`) : null;
}

/**
 * Lê `from`/`to` da URL (YYYY-MM-DD). Basta uma das pontas: o "pendente até o fim do período"
 * do painel não tem início. Data inválida é ignorada; início depois do fim anula o recorte.
 */
export function parseListPeriod(from: string | undefined, to: string | undefined) {
  const start = isoDate(from);
  const end = isoDate(to);
  if (!start && !end) return null;
  if (start && end && start > end) return null;
  return { end, start } satisfies ListPeriod;
}

type PeriodParameters = { from?: string; period?: string; to?: string };

/**
 * Período da lista a partir da URL. Datas escolhidas valem mais que tudo; `period=all` é "Tudo" e
 * `period=month`, o mês atual. Sem nenhum deles, a lista abre no mês atual, a menos que outro
 * filtro já a recorte: o atalho "Vencidas" e a busca por nome olham o histórico inteiro.
 */
export function resolveListPeriod(
  parameters: PeriodParameters,
  { narrowed, today }: { narrowed: boolean; today: string },
): ListPeriod | null {
  const custom = parseListPeriod(parameters.from, parameters.to);
  if (custom) return custom;
  if (parameters.period === "all") return null;
  if (narrowed && parameters.period !== "month") return null;
  return currentMonthPeriod(today);
}

export function currentMonthPeriod(today: string): ListPeriod {
  const [year, month] = today.split("-").map(Number);
  const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { end, month: true, start: `${today.slice(0, 7)}-01` };
}

/** Grava o período na URL, só quando ele difere do que a lista assumiria sozinha. */
export function writeListPeriod(
  search: URLSearchParams,
  period: ListPeriod | null,
  narrowed: boolean,
) {
  if (period?.month) {
    if (narrowed) search.set("period", "month");
  } else if (period) {
    if (period.start) search.set("from", period.start);
    if (period.end) search.set("to", period.end);
  } else if (!narrowed) {
    search.set("period", "all");
  }
}

/** Milissegundos que o relógio do fuso está à frente do UTC naquele instante. */
function zoneOffset(instant: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    month: "2-digit",
    second: "2-digit",
    timeZone,
    year: "numeric",
  }).formatToParts(new Date(instant));
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    value("year"),
    value("month") - 1,
    value("day"),
    value("hour"),
    value("minute"),
    value("second"),
  );
  return asUtc - instant;
}

/**
 * Instante UTC em que o dia começa no fuso do workspace. `paid_at` é instante: comparar com a
 * data pura cortaria o pagamento das 22h de Brasília no dia seguinte (ADR-0006). A segunda
 * passada acerta o dia em que o horário de verão muda.
 */
export function startOfDayInstant(date: string, timeZone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const midnight = Date.UTC(year, month - 1, day);
  const first = midnight - zoneOffset(midnight, timeZone);
  return new Date(midnight - zoneOffset(first, timeZone)).toISOString();
}

/** Limites para colunas de instante: `>= gte` e `< lt`, com o fim incluído por inteiro. */
export function periodInstants(period: ListPeriod, timeZone: string) {
  return {
    gte: period.start ? startOfDayInstant(period.start, timeZone) : null,
    lt: period.end ? startOfDayInstant(addDays(period.end, 1), timeZone) : null,
  };
}

/** "01/12/2026 a 31/12/2026", "Até 31/12/2026" ou "Desde 01/12/2026". */
export function describeListPeriod(period: ListPeriod) {
  if (period.start && period.end) {
    return `${formatDatePtBr(period.start)} a ${formatDatePtBr(period.end)}`;
  }
  return period.end ? `Até ${formatDatePtBr(period.end)}` : `Desde ${formatDatePtBr(period.start)}`;
}
