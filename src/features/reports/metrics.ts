import type { ReportTemplate } from "./schema";

/** Números de um período como vêm do banco (numeric chega como número ou texto). */
export type MetricsRow = {
  clicks: number | null;
  conversions: number | string | null;
  impressions: number | null;
  period_end: string;
  period_kind: string;
  period_start: string;
  revenue: number | string | null;
  spend: number | string | null;
};

export type PeriodMetrics = {
  clicks: number | null;
  conversions: number | null;
  /** Gasto ÷ resultados. Derivado, nunca gravado. */
  costPerResult: number | null;
  /** Cliques ÷ impressões, em %. */
  ctr: number | null;
  end: string;
  impressions: number | null;
  revenue: number | null;
  /** Receita ÷ gasto. Derivado, nunca gravado. */
  roas: number | null;
  spend: number | null;
  start: string;
};

function toNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function ratio(numerator: number | null, denominator: number | null) {
  if (numerator === null || denominator === null || denominator === 0) return null;
  return numerator / denominator;
}

export function toPeriodMetrics(row: MetricsRow): PeriodMetrics {
  const spend = toNumber(row.spend);
  const conversions = toNumber(row.conversions);
  const revenue = toNumber(row.revenue);
  const clicks = toNumber(row.clicks);
  const impressions = toNumber(row.impressions);
  const ctr = ratio(clicks, impressions);
  return {
    clicks,
    conversions,
    costPerResult: ratio(spend, conversions),
    ctr: ctr === null ? null : ctr * 100,
    end: row.period_end,
    impressions,
    revenue,
    roas: ratio(revenue, spend),
    spend,
    start: row.period_start,
  };
}

export type MetricKey =
  "clicks" | "conversions" | "costPerResult" | "ctr" | "revenue" | "roas" | "spend";

/** Para quem o número subir é bom. Custo por resultado é o contrário; gasto é neutro. */
export const metricDirection: Record<MetricKey, "higher" | "lower" | "neutral"> = {
  clicks: "higher",
  conversions: "higher",
  costPerResult: "lower",
  ctr: "higher",
  revenue: "higher",
  roas: "higher",
  spend: "neutral",
};

/** Nome do resultado conforme o modelo: contato para serviço local, venda para loja. */
export function resultNouns(template: ReportTemplate) {
  return template === "ecommerce"
    ? { plural: "vendas", singular: "venda", title: "Vendas" }
    : { plural: "contatos", singular: "contato", title: "Contatos" };
}

export function metricLabels(template: ReportTemplate): Record<MetricKey, string> {
  const nouns = resultNouns(template);
  return {
    clicks: "Cliques",
    conversions: nouns.title,
    costPerResult: `Custo por ${nouns.singular}`,
    ctr: "Taxa de cliques",
    revenue: "Receita",
    roas: "ROAS",
    spend: "Investimento",
  };
}

/** Variação percentual; nula quando não há base para comparar. */
export function variation(current: number | null, previous: number | null) {
  if (current === null || previous === null || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** Tom da variação: verde quando melhorou, vermelho quando piorou, neutro quando é gasto. */
export function variationTone(key: MetricKey, change: number | null) {
  if (change === null || Math.abs(change) < 0.5) return "neutral" as const;
  const direction = metricDirection[key];
  if (direction === "neutral") return "neutral" as const;
  const improved = direction === "higher" ? change > 0 : change < 0;
  return improved ? ("positive" as const) : ("negative" as const);
}

const integerFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const decimalFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const moneyFormat = new Intl.NumberFormat("pt-BR", { currency: "BRL", style: "currency" });

export function formatMetric(key: MetricKey, value: number | null) {
  if (value === null) return "—";
  switch (key) {
    case "spend":
    case "revenue":
    case "costPerResult":
      return moneyFormat.format(value);
    case "roas":
      return `${decimalFormat.format(value)}x`;
    case "ctr":
      return `${decimalFormat.format(value)}%`;
    case "conversions":
      return Number.isInteger(value) ? integerFormat.format(value) : decimalFormat.format(value);
    default:
      return integerFormat.format(value);
  }
}

/** "+12%", "-3,5%", "estável". */
export function formatVariation(change: number | null) {
  if (change === null) return null;
  if (Math.abs(change) < 0.5) return "estável";
  const rounded = Math.abs(change) >= 10 ? Math.round(change) : Math.round(change * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${decimalFormat.format(rounded)}%`;
}

/** Métricas exibidas nos cartões, na ordem de leitura, conforme o modelo. */
export function cardMetrics(template: ReportTemplate): MetricKey[] {
  return template === "ecommerce"
    ? ["revenue", "conversions", "roas", "spend", "costPerResult", "clicks"]
    : ["conversions", "costPerResult", "spend", "clicks", "ctr"];
}

/** Ordena por início e separa a linha de base. */
export function splitSeries(rows: MetricsRow[], kind: "month" | "week" | "cycle" = "month") {
  const series = rows
    .filter((row) => row.period_kind === kind)
    .sort((left, right) => (left.period_start < right.period_start ? -1 : 1))
    .map(toPeriodMetrics);
  const baselineRow = rows.find((row) => row.period_kind === "baseline");
  return { baseline: baselineRow ? toPeriodMetrics(baselineRow) : null, series };
}

/**
 * Linha de base mensal: a linha "antes da gestão" pode cobrir vários meses. Para comparar com
 * um mês, gasto e resultados viram média mensal; as razões (custo, ROAS) não mudam.
 */
export function monthlyBaseline(baseline: PeriodMetrics | null) {
  if (!baseline) return null;
  const [startYear, startMonth] = baseline.start.split("-").map(Number);
  const [endYear, endMonth] = baseline.end.split("-").map(Number);
  const months = Math.max(1, (endYear - startYear) * 12 + (endMonth - startMonth) + 1);
  const perMonth = (value: number | null) => (value === null ? null : value / months);
  return {
    ...baseline,
    clicks: perMonth(baseline.clicks),
    conversions: perMonth(baseline.conversions),
    impressions: perMonth(baseline.impressions),
    months,
    revenue: perMonth(baseline.revenue),
    spend: perMonth(baseline.spend),
  };
}
