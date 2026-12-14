import { formatDatePtBr } from "@/features/mvp/format";
import { formatMetric, metricLabels } from "@/features/reports/metrics";
import { periodLabel, type ReportPeriod } from "@/features/reports/periods";
import type { ReportAction, ReportTemplate } from "@/features/reports/schema";
import type { ReportView } from "@/features/reports/view";

import { EvolutionChart } from "./evolution-chart";
import { MetricCards } from "./metric-cards";
import { ResultSources } from "./result-sources";

export type ReportSheetProps = {
  actions: ReportAction[];
  agencyName: string;
  clientName: string;
  highlight: string | null;
  managementStart: string | null;
  nextSteps: string[];
  period: ReportPeriod;
  targets: { costPerResult: number | null; roas: number | null };
  template: ReportTemplate;
  view: ReportView;
};

function SheetHeader({
  agencyName,
  clientName,
  page,
  period,
}: {
  agencyName: string;
  clientName: string;
  page: number;
  period: ReportPeriod;
}) {
  return (
    <header className="report-sheet__header">
      <div>
        <p className="report-sheet__eyebrow">{agencyName}</p>
        <p className="report-sheet__client">{clientName}</p>
      </div>
      <p className="report-sheet__period">
        Relatório de {periodLabel(period)}
        <span>Página {page} de 3</span>
      </p>
    </header>
  );
}

/**
 * Relatório do cliente em três páginas A4. Só entra o que é do cliente: números do período,
 * textos do relatório e a meta combinada. Nota interna, comissão, cobrança e verba de mídia
 * cobrada nunca chegam a este componente.
 */
export function ReportSheet(props: ReportSheetProps) {
  const { view } = props;
  const labels = metricLabels(props.template);
  const header = (page: number) => (
    <SheetHeader
      agencyName={props.agencyName}
      clientName={props.clientName}
      page={page}
      period={props.period}
    />
  );
  return (
    <div className="report-sheet">
      <section aria-label="Página 1: resumo do período" className="report-page">
        {header(1)}
        <h1 className="report-sheet__title">Como foi {periodLabel(props.period)}</h1>
        <div className="report-sheet__highlight">
          <h2>Destaque do período</h2>
          <p>{props.highlight || "Destaque ainda não escrito."}</p>
        </div>
        <h2 className="report-sheet__heading">Os números</h2>
        <MetricCards
          comparisons={view.comparisons}
          current={view.current}
          maskable={false}
          template={props.template}
        />
        {props.targets.costPerResult || props.targets.roas ? (
          <p className="report-sheet__note">
            Meta combinada:{" "}
            {[
              props.targets.costPerResult
                ? `${labels.costPerResult.toLowerCase()} até ${formatMetric("costPerResult", props.targets.costPerResult)}`
                : null,
              props.targets.roas
                ? `ROAS a partir de ${formatMetric("roas", props.targets.roas)}`
                : null,
            ]
              .filter(Boolean)
              .join(" e ")}
            .
          </p>
        ) : null}
        <p className="report-sheet__note">
          Investimento é o valor gasto na plataforma de anúncios no período.
        </p>
      </section>

      <section aria-label="Página 2: evolução e origem dos resultados" className="report-page">
        {header(2)}
        <h2 className="report-sheet__heading" id="report-sheet-evolution">
          Evolução desde o início da gestão
          {props.managementStart ? (
            <span> · desde {formatDatePtBr(props.managementStart)}</span>
          ) : null}
        </h2>
        <EvolutionChart
          baseline={view.baseline}
          headingId="report-sheet-evolution"
          maskable={false}
          kind={view.evolutionKind}
          series={view.evolution}
          template={props.template}
        />
        <h2 className="report-sheet__heading">Onde estão os resultados</h2>
        <ResultSources breakdowns={view.breakdowns} template={props.template} />
      </section>

      <section aria-label="Página 3: o que fizemos e próximos passos" className="report-page">
        {header(3)}
        <h2 className="report-sheet__heading">O que fizemos</h2>
        {props.actions.length ? (
          <ul className="report-actions">
            {props.actions.map((action, index) => (
              <li className="report-action" key={`${action.front}-${index}`}>
                <span className="report-action__front">{action.front}</span>
                <span className="report-action__text">{action.action}</span>
                {action.result ? (
                  <span className="report-action__result">Resultado: {action.result}</span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="report-sheet__note">Nenhuma ação registrada para o período.</p>
        )}
        <h2 className="report-sheet__heading">Próximos passos</h2>
        {props.nextSteps.length ? (
          <ol className="report-steps">
            {props.nextSteps.map((step, index) => (
              <li key={`${index}-${step}`}>{step}</li>
            ))}
          </ol>
        ) : (
          <p className="report-sheet__note">Próximos passos ainda não definidos.</p>
        )}
        <footer className="report-sheet__footer">
          {props.agencyName} · relatório de {periodLabel(props.period)} para {props.clientName}
        </footer>
      </section>
    </div>
  );
}
