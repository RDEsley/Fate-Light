import type { Route } from "next";
import Link from "next/link";

import { Icon, type IconName } from "@/components/ui/icon";
import { formatCurrency } from "@/features/mvp/format";
import type { DueSummary } from "@/features/mvp/due-summary";

function money(cents: number) {
  return formatCurrency(cents / 100);
}

/**
 * Faixa de totais de Cobranças e Despesas, no mesmo padrão do resumo de Domínios. Zero fica
 * apagado: a cor só aparece quando há algo para olhar.
 */
export function DueSummaryStrip({
  hrefs,
  paidLabel,
  summary,
}: {
  /** Quando informado, cada total vira atalho para a lista filtrada pela mesma situação. */
  hrefs?: { overdue: string; paid: string; upcoming: string };
  /** "Recebido no mês" em cobranças, "Pago no mês" em despesas; sem "no mês" em outro período. */
  paidLabel: string;
  summary: DueSummary;
}) {
  const revenue = summary.revenueCents;
  const items = [
    {
      cents: summary.overdue.cents,
      count: summary.overdue.count,
      href: hrefs?.overdue,
      icon: "alert-circle",
      label: "Vencidas",
      revenueCents: revenue?.overdue,
      tone: "negative",
    },
    {
      cents: summary.upcoming.cents,
      count: summary.upcoming.count,
      href: hrefs?.upcoming,
      icon: "calendar",
      label: "A vencer",
      revenueCents: revenue?.upcoming,
      tone: "warning",
    },
    {
      cents: summary.paidCents,
      count: null,
      href: hrefs?.paid,
      icon: "check-circle",
      label: paidLabel,
      revenueCents: revenue?.paid,
      tone: "brand",
    },
  ] satisfies {
    cents: number;
    count: number | null;
    href?: string;
    icon: IconName;
    label: string;
    revenueCents?: number;
    tone: string;
  }[];
  return (
    <dl aria-label="Resumo" className="stat-strip stat-strip--three mb-4">
      {items.map((item) => (
        <div
          className="stat-strip__item"
          data-tone={item.tone}
          data-zero={item.cents === 0 ? "true" : undefined}
          key={item.label}
        >
          <dt>
            <Icon className="size-3.5" name={item.icon} />
            {item.href ? (
              <Link className="stat-strip__link" href={item.href as Route}>
                {item.label}
              </Link>
            ) : (
              item.label
            )}
            {item.count === null ? null : ` · ${item.count}`}
          </dt>
          <dd>
            <span data-financial-value="">{money(item.cents)}</span>
            {/* Mesmo padrão da linha da cobrança: o bruto em destaque e, quando há verba de
                mídia ou repasse, a receita própria embaixo — o número que o painel mostra. */}
            {item.revenueCents !== undefined && item.revenueCents !== item.cents ? (
              <small className="stat-strip__note">
                receita <span data-financial-value="">{money(item.revenueCents)}</span>
              </small>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
