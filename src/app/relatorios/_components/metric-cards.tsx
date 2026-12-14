import {
  cardMetrics,
  formatMetric,
  formatVariation,
  metricLabels,
  variation,
  variationTone,
  type MetricKey,
  type PeriodMetrics,
} from "@/features/reports/metrics";
import type { ReportTemplate } from "@/features/reports/schema";

type Comparison = { label: string; metrics: PeriodMetrics | null };

const moneyMetrics = new Set<MetricKey>(["spend", "revenue", "costPerResult"]);

/**
 * Cartões do período: o número do mês e como ele se compara com o mês anterior e com o começo
 * (linha de base ou primeiro mês da gestão). Verde quando melhorou, vermelho quando piorou; o
 * texto diz a mesma coisa, então a cor nunca é a única pista.
 */
export function MetricCards({
  comparisons,
  current,
  maskable = true,
  template,
}: {
  comparisons: Comparison[];
  current: PeriodMetrics | null;
  /** "Esconder valores" vale na tela; no relatório impresso, nunca. */
  maskable?: boolean;
  template: ReportTemplate;
}) {
  const labels = metricLabels(template);
  return (
    <ul className="report-cards">
      {cardMetrics(template).map((key) => {
        const value = current?.[key] ?? null;
        return (
          <li className="report-card" key={key}>
            <span className="report-card__label">{labels[key]}</span>
            <strong
              className="report-card__value"
              data-financial-value={maskable && moneyMetrics.has(key) ? "" : undefined}
            >
              {formatMetric(key, value)}
            </strong>
            {comparisons.map((comparison) => {
              const change = variation(value, comparison.metrics?.[key] ?? null);
              const text = formatVariation(change);
              if (!text) return null;
              return (
                <span
                  className="report-card__change"
                  data-tone={variationTone(key, change)}
                  key={comparison.label}
                >
                  {text} <span className="report-card__against">{comparison.label}</span>
                </span>
              );
            })}
          </li>
        );
      })}
    </ul>
  );
}
