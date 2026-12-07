import type { Route } from "next";
import Link from "next/link";

import { PeriodRangePicker } from "@/app/dashboard/period-range-picker";
import { Icon } from "@/components/ui/icon";
import { describeListPeriod, type ListPeriod } from "@/features/search/list-period";

/**
 * Recorte de datas de Cobranças e Despesas, ao lado da busca. É o destino dos cartões do painel:
 * o número do cartão e a lista aberta pelo clique passam a cobrir o mesmo período.
 */
export function ListPeriodBar({
  baseHref,
  clearHref,
  period,
  today,
}: {
  /** A lista com os outros filtros e sem `from`/`to`; o seletor acrescenta as datas. */
  baseHref: string;
  clearHref: string;
  period: ListPeriod | null;
  today: string;
}) {
  const end = period?.end ?? today;
  return (
    <div className="list-period-bar" data-active={period ? "true" : undefined}>
      <PeriodRangePicker
        baseHref={baseHref}
        end={end}
        label={period ? describeListPeriod(period) : "Qualquer data"}
        start={period?.start ?? (end < today ? end : today)}
        title="Período"
        today={today}
      />
      {period ? (
        <Link
          aria-label="Limpar período"
          className="list-period-bar__clear"
          href={clearHref as Route}
        >
          <Icon className="size-4" name="x" />
        </Link>
      ) : null}
    </div>
  );
}

/** Qual data cada situação usa, para o recorte não parecer arbitrário. */
export function ListPeriodNote({ clearHref, note }: { clearHref: string; note: string }) {
  return (
    <p className="list-filters__note">
      <Icon className="size-3.5" name="info" />
      {note} <Link href={clearHref as Route}>Limpar período</Link>
    </p>
  );
}
