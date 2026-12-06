import { addDays } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";

export type TrendMonth = {
  /** Último dia considerado: o fim do mês ou hoje, no mês corrente. */
  end: string;
  /** "dez", "jan"... para o eixo. */
  label: string;
  /** "dezembro de 2026" para leitores de tela e a tabela. */
  longLabel: string;
  start: string;
};

export type TrendPoint = TrendMonth & {
  expensesCents: number;
  revenueCents: number;
};

const shortMonth = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  timeZone: "UTC",
  year: "numeric",
});

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Os últimos `count` meses civis até o de `today`, do mais antigo ao atual. */
export function recentMonths(today: string, count = 6): TrendMonth[] {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, index) => {
    const offset = count - 1 - index;
    const first = new Date(Date.UTC(year, month - 1 - offset, 1));
    const start = first.toISOString().slice(0, 10);
    const nextFirst = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1));
    const monthEnd = addDays(nextFirst.toISOString().slice(0, 10), -1);
    return {
      end: offset === 0 ? today : monthEnd,
      label: shortMonth.format(first).replace(".", ""),
      longLabel: capitalize(longMonth.format(first)),
      start,
    };
  });
}

/** Valores da RPC (numeric em texto ou número) convertidos em centavos inteiros. */
export function trendPoint(
  month: TrendMonth,
  summary: { expenses_paid?: number | string | null; own_received?: number | string | null } | null,
): TrendPoint {
  return {
    ...month,
    expensesCents: persistedToCents(summary?.expenses_paid ?? 0) ?? 0,
    revenueCents: persistedToCents(summary?.own_received ?? 0) ?? 0,
  };
}
