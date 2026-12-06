import type { Route } from "next";
import Link from "next/link";

import { PeriodRangePicker } from "@/app/dashboard/period-range-picker";
import { describeListPeriod, type ListPeriod } from "@/features/search/list-period";

/**
 * Recorte de datas de Cobranças e Despesas. É o destino dos cartões do painel: o número do
 * cartão e a lista aberta pelo clique passam a cobrir o mesmo período.
 */
export function ListPeriodBar({
  baseHref,
  clearHref,
  note,
  period,
  today,
}: {
  /** A lista com os outros filtros e sem `from`/`to`; o seletor acrescenta as datas. */
  baseHref: string;
  clearHref: string;
  /** Qual data cada situação usa, para o recorte não parecer arbitrário. */
  note: string;
  period: ListPeriod | null;
  today: string;
}) {
  const end = period?.end ?? today;
  return (
    <div className="list-period-bar">
      <PeriodRangePicker
        baseHref={baseHref}
        end={end}
        label={period ? describeListPeriod(period) : "Qualquer data"}
        start={period?.start ?? (end < today ? end : today)}
        title="Período"
        today={today}
      />
      {period ? (
        <p className="text-muted text-xs">
          {note} <Link href={clearHref as Route}>Limpar período</Link>
        </p>
      ) : null}
    </div>
  );
}
