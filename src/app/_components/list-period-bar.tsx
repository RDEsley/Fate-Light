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
  const custom = period && !period.month ? period : null;
  const end = custom?.end ?? today;
  return (
    <div className="list-period-bar" data-active={custom ? "true" : undefined}>
      <PeriodRangePicker
        baseHref={baseHref}
        end={end}
        label={custom ? describeListPeriod(custom) : "Outras datas"}
        start={custom?.start ?? (end < today ? end : today)}
        title="Período"
        today={today}
      />
      {custom ? (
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

/** Os dois recortes mais usados, sempre à vista: o mês em que a lista abre e o histórico todo. */
export function ListPeriodPills({
  allHref,
  monthHref,
  period,
}: {
  allHref: string;
  monthHref: string;
  period: ListPeriod | null;
}) {
  return (
    <>
      <nav aria-label="Filtrar por período" className="client-filter-pills">
        <Link aria-current={period?.month ? "page" : undefined} href={monthHref as Route}>
          Este mês
        </Link>
        <Link aria-current={period ? undefined : "page"} href={allHref as Route}>
          Tudo
        </Link>
      </nav>
      <span aria-hidden="true" className="list-filters__divider" />
    </>
  );
}

/** Qual data cada situação usa, para o recorte não parecer arbitrário. */
export function ListPeriodNote({ note }: { note: string }) {
  return (
    <p className="list-filters__note">
      <Icon className="size-3.5" name="info" />
      {note}
    </p>
  );
}
