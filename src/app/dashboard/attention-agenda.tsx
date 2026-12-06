import type { Route } from "next";
import Link from "next/link";

import { Icon, type IconName } from "@/components/ui/icon";
import { alertSources, type AlertRow, type AlertSource } from "@/features/alerts/board";
import { formatCurrency, formatDatePtBr } from "@/features/mvp/format";

const sourceIcons: Record<AlertSource, IconName> = {
  adjustment: "briefcase",
  charge: "receipt",
  domain: "globe",
  expense: "wallet",
  manual: "bell",
};

const deadlineClasses = {
  danger: "charge-status--overdue",
  neutral: "charge-status--cancelled",
  warning: "charge-status--pending",
};

/** Quantos itens a agenda do painel mostra; o restante fica na central de alertas. */
export const agendaSize = 6;

/**
 * "Precisa de atenção" do painel: um só bloco com o resumo e os próximos itens, do atraso
 * mais antigo ao que vence nesta semana. Antes eram seis quadros separados por tipo, que
 * repetiam a central de alertas e ocupavam a metade de baixo do painel.
 */
export function AttentionAgenda({
  rows,
  summary,
  total,
}: {
  /** Atrasados e desta semana, já ordenados por `toAlertRows`. */
  rows: AlertRow[];
  summary: string;
  total: number;
}) {
  const shown = rows.slice(0, agendaSize);
  const rest = total - shown.length;
  return (
    <section
      aria-labelledby="attention-title"
      className="attention-agenda"
      data-tone={total ? "warning" : "positive"}
    >
      <div className="attention-agenda__head">
        <span className="attention-agenda__icon">
          <Icon name={total ? "bell" : "check"} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-black tracking-[.12em] uppercase">Precisa de atenção</p>
          <h2 className="mt-1 text-xl font-black" id="attention-title">
            {total
              ? `${total} ${total === 1 ? "alerta aberto" : "alertas abertos"}`
              : "Nenhuma urgência agora"}
          </h2>
          <p className="text-muted mt-1 text-sm">
            {total ? summary : "Tudo em dia. Aproveite para planejar o próximo passo."}
          </p>
        </div>
        <Link className="attention-agenda__all" href="/alertas">
          Abrir central de alertas
        </Link>
      </div>
      {shown.length ? (
        <ul className="attention-agenda__list">
          {shown.map((row) => (
            <li key={row.id}>
              <Link className="attention-agenda__item" href={row.href as Route}>
                <span className={`charge-status ${deadlineClasses[row.deadline.tone]}`}>
                  {row.deadline.label}
                </span>
                <span className="attention-agenda__text">
                  <strong>{row.subject}</strong>
                  <small>
                    <Icon className="size-3.5 shrink-0" name={sourceIcons[row.source]} />
                    {[alertSources[row.source].label, row.owner].filter(Boolean).join(" · ")}
                  </small>
                </span>
                <span className="attention-agenda__value" data-financial-value>
                  {row.amount === null ? formatDatePtBr(row.date) : formatCurrency(row.amount)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {rest > 0 && shown.length ? (
        <Link className="attention-agenda__more" href="/alertas">
          {rest === 1 ? "Mais 1 alerta" : `Mais ${rest} alertas`} na central
          <Icon className="size-4" name="chevron-right" />
        </Link>
      ) : null}
    </section>
  );
}
