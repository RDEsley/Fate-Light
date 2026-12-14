import type { CSSProperties } from "react";

import {
  formatMetric,
  metricLabels,
  resultNouns,
  type PeriodMetrics,
} from "@/features/reports/metrics";
import { periodLabel, shortMonthLabel } from "@/features/reports/periods";
import type { ReportTemplate } from "@/features/reports/schema";

/**
 * Resultados mês a mês desde o início da gestão, no mesmo estilo do gráfico do painel: barras em
 * CSS, sem biblioteca. A linha tracejada é a média mensal de antes da gestão. As barras são
 * decorativas para leitores de tela; a tabela logo abaixo traz os mesmos números.
 */
export function EvolutionChart({
  baseline,
  headingId,
  kind = "month",
  maskable = true,
  series,
  template,
}: {
  baseline: (PeriodMetrics & { months: number }) | null;
  headingId: string;
  /** Cliente por ciclo de cobrança vê uma barra por ciclo, rotulada pelo mês em que começa. */
  kind?: "month" | "cycle";
  maskable?: boolean;
  series: PeriodMetrics[];
  template: ReportTemplate;
}) {
  const labels = metricLabels(template);
  const nouns = resultNouns(template);
  const values = series.map((period) => period.conversions ?? 0);
  const baselineValue = baseline?.conversions ?? null;
  const max = Math.max(1, ...values, baselineValue ?? 0);
  const height = (value: number) => (value ? Math.max(2, Math.round((value / max) * 100)) : 0);
  const best = Math.max(...values, 0);

  const unit = kind === "cycle" ? "ciclo" : "mês";
  if (!series.length) {
    return (
      <p className="text-muted text-sm">
        Ainda não há {kind === "cycle" ? "ciclos" : "meses"} com números para este cliente.
      </p>
    );
  }

  return (
    <div>
      <div
        aria-hidden="true"
        className="report-chart"
        style={{ "--report-chart-columns": series.length } as CSSProperties}
      >
        {series.map((period) => {
          const value = period.conversions ?? 0;
          return (
            <div className="report-chart__month" key={period.start}>
              <span className="report-chart__value">
                {formatMetric("conversions", period.conversions)}
              </span>
              <div className="report-chart__track">
                {baselineValue !== null ? (
                  <span
                    className="report-chart__baseline"
                    style={{ bottom: `${height(baselineValue)}%` }}
                  />
                ) : null}
                <span
                  className="report-chart__bar"
                  data-best={value > 0 && value === best ? "true" : undefined}
                  style={{ height: `${height(value)}%` }}
                />
              </div>
              <span className="report-chart__label">{shortMonthLabel(period.start)}</span>
              <span className="report-chart__cost" data-financial-value={maskable ? "" : undefined}>
                {formatMetric("costPerResult", period.costPerResult)}
              </span>
            </div>
          );
        })}
      </div>
      <p className="text-muted mt-2 text-xs">
        Barras: {nouns.plural} por {unit}. Embaixo, o {labels.costPerResult.toLowerCase()}.
        {baselineValue !== null
          ? ` Linha tracejada: média de ${formatMetric("conversions", baselineValue)} por mês antes da gestão (${baseline?.months} ${baseline?.months === 1 ? "mês" : "meses"}).`
          : ""}
      </p>

      <div className="sr-only">
        <table aria-labelledby={headingId}>
          <thead>
            <tr>
              <th scope="col">{kind === "cycle" ? "Ciclo" : "Mês"}</th>
              <th scope="col">{labels.conversions}</th>
              <th scope="col">{labels.spend}</th>
              <th scope="col">{labels.costPerResult}</th>
            </tr>
          </thead>
          <tbody>
            {baseline ? (
              <tr>
                <th scope="row">Média mensal antes da gestão</th>
                <td>{formatMetric("conversions", baseline.conversions)}</td>
                <td>{formatMetric("spend", baseline.spend)}</td>
                <td>{formatMetric("costPerResult", baseline.costPerResult)}</td>
              </tr>
            ) : null}
            {series.map((period) => (
              <tr key={period.start}>
                <th scope="row">{periodLabel({ end: period.end, kind, start: period.start })}</th>
                <td>{formatMetric("conversions", period.conversions)}</td>
                <td>{formatMetric("spend", period.spend)}</td>
                <td>{formatMetric("costPerResult", period.costPerResult)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
