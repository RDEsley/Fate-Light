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
  const items = [
    {
      cents: summary.overdue.cents,
      count: summary.overdue.count,
      label: "Vencidas",
      tone: "negative",
    },
    {
      cents: summary.upcoming.cents,
      count: summary.upcoming.count,
      label: "A vencer",
      tone: "warning",
    },
    { cents: summary.paidThisMonthCents, count: null, label: paidLabel, tone: "brand" },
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
          <dd>{money(item.cents)}</dd>
        </div>
      ))}
    </dl>
  );
}
