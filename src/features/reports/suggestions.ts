import { formatMetric, resultNouns, type PeriodMetrics } from "./metrics";
import { shortMonthLabel } from "./periods";
import type { ReportTemplate, StoredBreakdowns } from "./schema";

export type ReportSuggestion = {
  detail: string;
  id: string;
  title: string;
  tone: "info" | "positive" | "warning";
};

type SuggestionInput = {
  /** Detalhes do período em foco (serviços, regiões, produtos, canais). */
  breakdowns: StoredBreakdowns | null;
  /** Série mensal até o período em foco, inclusive, em ordem cronológica. */
  series: PeriodMetrics[];
  targets: { costPerResult: number | null; roas: number | null };
  template: ReportTemplate;
};

const percent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0, style: "percent" });

function share(part: number, total: number) {
  return total > 0 ? part / total : 0;
}

/** O custo por resultado subiu em cada um dos três últimos meses. */
function risingCost(series: PeriodMetrics[], template: ReportTemplate): ReportSuggestion[] {
  const recent = series.slice(-4).map((period) => period.costPerResult);
  if (recent.length < 4 || recent.some((value) => value === null)) return [];
  const values = recent as number[];
  const rising = values.every((value, index) => index === 0 || value > values[index - 1]);
  if (!rising) return [];
  const noun = resultNouns(template).singular;
  return [
    {
      detail: `Foi de ${formatMetric("costPerResult", values[0])} para ${formatMetric("costPerResult", values[3])}. Vale explicar o motivo (concorrência, sazonalidade, mudança no site) e dizer o que será ajustado.`,
      id: "rising-cost",
      title: `Custo por ${noun} subindo há 3 meses`,
      tone: "warning",
    },
  ];
}

/** Um item concentra metade ou mais dos resultados do período. */
function concentration(breakdowns: StoredBreakdowns | null): ReportSuggestion[] {
  if (!breakdowns) return [];
  const groups = [
    { article: "um", items: breakdowns.services, kind: "serviço" },
    { article: "uma", items: breakdowns.regions, kind: "região" },
    { article: "um", items: breakdowns.products, kind: "produto" },
  ];
  return groups.flatMap(({ article, items, kind }) => {
    const counted = items.filter((item) => typeof item.conversions === "number");
    if (counted.length < 2) return [];
    const total = counted.reduce((sum, item) => sum + (item.conversions ?? 0), 0);
    const top = [...counted].sort((a, b) => (b.conversions ?? 0) - (a.conversions ?? 0))[0];
    const topShare = share(top.conversions ?? 0, total);
    if (topShare < 0.5) return [];
    return [
      {
        detail: `${top.label} trouxe ${percent.format(topShare)} dos resultados. Bom ponto para reforçar o que funciona ou para diversificar, se a dependência for um risco.`,
        id: `concentration-${kind}`,
        title: `Resultado concentrado em ${article} ${kind}`,
        tone: "info" as const,
      },
    ];
  });
}

/** Mês com resultado 25% ou mais abaixo da média dos três anteriores. */
function weakMonth(series: PeriodMetrics[], template: ReportTemplate): ReportSuggestion[] {
  const current = series.at(-1);
  const previous = series.slice(-4, -1).map((period) => period.conversions);
  if (!current || current.conversions === null || previous.length < 3) return [];
  if (previous.some((value) => value === null)) return [];
  const average = (previous as number[]).reduce((sum, value) => sum + value, 0) / 3;
  if (average <= 0 || current.conversions > average * 0.75) return [];
  const nouns = resultNouns(template);
  return [
    {
      detail: `${formatMetric("conversions", current.conversions)} ${nouns.plural} contra uma média de ${formatMetric("conversions", Math.round(average))} nos três meses anteriores. Explique no destaque o que aconteceu antes que o cliente pergunte.`,
      id: "weak-month",
      title: "Mês mais fraco que a média",
      tone: "warning",
    },
  ];
}

/** Melhor mês desde o início da gestão. */
function bestMonth(series: PeriodMetrics[], template: ReportTemplate): ReportSuggestion[] {
  const current = series.at(-1);
  if (!current || current.conversions === null || series.length < 3) return [];
  const best = Math.max(...series.slice(0, -1).map((period) => period.conversions ?? 0));
  if (current.conversions <= best) return [];
  const nouns = resultNouns(template);
  return [
    {
      detail: `${formatMetric("conversions", current.conversions)} ${nouns.plural}, acima do recorde anterior de ${formatMetric("conversions", best)}. Um bom destaque para abrir o relatório.`,
      id: "best-month",
      title: "Melhor mês desde o início da gestão",
      tone: "positive",
    },
  ];
}

/** Investimento subiu bem mais que os resultados. */
function spendWithoutReturn(series: PeriodMetrics[], template: ReportTemplate) {
  const [previous, current] = series.slice(-2);
  if (!previous || !current) return [];
  const values = [previous.spend, current.spend, previous.conversions, current.conversions];
  if (values.some((value) => value === null || value === 0)) return [];
  const spendChange = (current.spend! - previous.spend!) / previous.spend!;
  const resultChange = (current.conversions! - previous.conversions!) / previous.conversions!;
  if (spendChange < 0.2 || resultChange >= spendChange / 4) return [];
  return [
    {
      detail: `O investimento subiu ${percent.format(spendChange)} e os ${resultNouns(template).plural} ${resultChange >= 0 ? `só ${percent.format(resultChange)}` : `caíram ${percent.format(-resultChange)}`}. Mostre onde a verba a mais foi aplicada e quando deve responder.`,
      id: "spend-without-return",
      title: "Mais investimento sem resultado proporcional",
      tone: "warning" as const,
    },
  ];
}

/** Fora da meta combinada com o cliente. */
function offTarget(
  series: PeriodMetrics[],
  targets: SuggestionInput["targets"],
  template: ReportTemplate,
): ReportSuggestion[] {
  const current = series.at(-1);
  if (!current) return [];
  const items: ReportSuggestion[] = [];
  const noun = resultNouns(template).singular;
  if (targets.costPerResult && current.costPerResult !== null) {
    const above = current.costPerResult > targets.costPerResult;
    items.push({
      detail: above
        ? `Ficou em ${formatMetric("costPerResult", current.costPerResult)}, acima da meta de ${formatMetric("costPerResult", targets.costPerResult)}. Diga nos próximos passos como pretende voltar para a meta.`
        : `${formatMetric("costPerResult", current.costPerResult)}, dentro da meta de ${formatMetric("costPerResult", targets.costPerResult)}.`,
      id: "target-cost",
      title: above ? `Custo por ${noun} acima da meta` : `Custo por ${noun} dentro da meta`,
      tone: above ? "warning" : "positive",
    });
  }
  if (targets.roas && current.roas !== null) {
    const below = current.roas < targets.roas;
    items.push({
      detail: below
        ? `ROAS de ${formatMetric("roas", current.roas)}, abaixo da meta de ${formatMetric("roas", targets.roas)}.`
        : `ROAS de ${formatMetric("roas", current.roas)}, acima da meta de ${formatMetric("roas", targets.roas)}.`,
      id: "target-roas",
      title: below ? "ROAS abaixo da meta" : "ROAS acima da meta",
      tone: below ? "warning" : "positive",
    });
  }
  return items;
}

/** Período sem números: o relatório não tem o que mostrar. */
function missingData(series: PeriodMetrics[]): ReportSuggestion[] {
  const current = series.at(-1);
  if (current && (current.spend !== null || current.conversions !== null)) return [];
  return [
    {
      detail: "Importe o arquivo do período para preencher os cartões e o gráfico.",
      id: "missing-data",
      title: current ? `Sem números de ${shortMonthLabel(current.start)}` : "Sem números ainda",
      tone: "info",
    },
  ];
}

/**
 * Sugestões determinísticas para apoiar o texto do relatório. São regras sobre a série, sem IA:
 * o mesmo dado gera sempre a mesma sugestão, e quem escreve decide o que usar. O assistente
 * pode receber esta lista como contexto numa fase seguinte.
 */
export function reportSuggestions(input: SuggestionInput): ReportSuggestion[] {
  const missing = missingData(input.series);
  if (missing.length) return missing;
  return [
    ...bestMonth(input.series, input.template),
    ...weakMonth(input.series, input.template),
    ...risingCost(input.series, input.template),
    ...spendWithoutReturn(input.series, input.template),
    ...offTarget(input.series, input.targets, input.template),
    ...concentration(input.breakdowns),
  ];
}
