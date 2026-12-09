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
  paidLabel,
  summary,
}: {
  /** "Recebido no mês" em cobranças, "Pago no mês" em despesas. */
  paidLabel: string;
  summary: DueSummary;
}) {
  const revenue = summary.revenueCents;
  const items = [
    {
      cents: summary.overdue.cents,
      count: summary.overdue.count,
      label: "Vencidas",
      revenueCents: revenue?.overdue,
      tone: "negative",
    },
    {
      cents: summary.upcoming.cents,
      count: summary.upcoming.count,
      label: "A vencer",
      revenueCents: revenue?.upcoming,
      tone: "warning",
    },
    {
      cents: summary.paidThisMonthCents,
      count: null,
      label: paidLabel,
      revenueCents: revenue?.paidThisMonth,
      tone: "brand",
    },
  ] as const;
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
            {item.label}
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
