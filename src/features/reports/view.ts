import {
  monthlyBaseline,
  splitSeries,
  toPeriodMetrics,
  type MetricsRow,
  type PeriodMetrics,
} from "./metrics";
import {
  monthStartOf,
  previousPeriod,
  previousPeriodNoun,
  type ReportPeriod,
  type ReportPeriodKind,
} from "./periods";
import { readBreakdowns, type ReportTemplate } from "./schema";
import { reportSuggestions } from "./suggestions";

/** Quantos meses o gráfico de evolução mostra; mais que isso não cabe numa página A4. */
export const evolutionMonths = 12;

type Row = MetricsRow & { breakdowns?: unknown };

/**
 * Tudo o que o relatório de um período mostra, montado a partir dos números do cliente. Usado
 * pela tela de edição, pela página de impressão e pelo painel do cliente, para os três sempre
 * contarem a mesma história.
 */
export function buildReportView(input: {
  managementStart: string | null;
  metrics: Row[];
  period: ReportPeriod;
  targets: { costPerResult: number | null; roas: number | null };
  template: ReportTemplate;
}) {
  const { metrics, period } = input;
  const kind: ReportPeriodKind = period.kind;
  const find = (start: string) =>
    metrics.find((row) => row.period_kind === kind && row.period_start === start) ?? null;
  const currentRow = find(period.start);
  const previousRow = find(previousPeriod(period).start);
  // Evolução por ciclo para cliente de ciclo; mês e semana olham a série mensal.
  const evolutionKind: "cycle" | "month" = kind === "cycle" ? "cycle" : "month";
  const { baseline, series: monthly } = splitSeries(metrics, evolutionKind);
  const managementMonth = input.managementStart ? monthStartOf(input.managementStart) : null;

  // Evolução: meses da gestão até o período do relatório (para semana, até o mês dela).
  const lastMonth = kind === "cycle" ? period.start : monthStartOf(period.start);
  const evolution = monthly
    .filter((month) => month.start <= lastMonth)
    .filter((month) => !managementMonth || month.start >= managementMonth)
    .slice(-evolutionMonths);

  const monthlyBase = monthlyBaseline(baseline);
  const first = evolution[0] ?? null;
  const startComparison: { label: string; metrics: PeriodMetrics | null } | null = monthlyBase
    ? { label: "vs. antes da gestão", metrics: monthlyBase }
    : first && first.start !== period.start && kind !== "week"
      ? { label: kind === "cycle" ? "vs. 1º ciclo" : "vs. 1º mês", metrics: first }
      : null;

  const current = currentRow ? toPeriodMetrics(currentRow) : null;
  const previous = previousRow ? toPeriodMetrics(previousRow) : null;
  const breakdowns = currentRow ? readBreakdowns(currentRow.breakdowns) : null;

  // Sugestões olham a série do tipo do relatório até o período em foco.
  const focusSeries = splitSeries(metrics, kind).series.filter(
    (item) => item.start <= period.start,
  );
  const suggestions = reportSuggestions({
    breakdowns,
    series: currentRow ? focusSeries : [...focusSeries, emptyMetrics(period)],
    targets: input.targets,
    template: input.template,
  });

  return {
    baseline: monthlyBase,
    breakdowns,
    comparisons: [
      { label: `vs. ${previousPeriodNoun(kind)}`, metrics: previous },
      ...(startComparison ? [startComparison] : []),
    ],
    current,
    evolution,
    evolutionKind,
    previous,
    suggestions,
  };
}

function emptyMetrics(period: ReportPeriod): PeriodMetrics {
  return {
    clicks: null,
    conversions: null,
    costPerResult: null,
    ctr: null,
    end: period.end,
    impressions: null,
    revenue: null,
    roas: null,
    spend: null,
    start: period.start,
  };
}

export type ReportView = ReturnType<typeof buildReportView>;
