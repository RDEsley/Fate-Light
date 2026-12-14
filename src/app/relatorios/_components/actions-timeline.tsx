import { periodLabel, type ReportPeriodKind } from "@/features/reports/periods";
import type { ReportAction } from "@/features/reports/schema";

export type TimelineEntry = {
  actions: ReportAction[];
  end: string;
  kind: ReportPeriodKind;
  start: string;
};

/**
 * Linha do tempo das ações: o que foi feito em cada período, com a frente de trabalho e o
 * resultado. Sai dos relatórios, mais novo primeiro, para o cliente ver a gestão acumulada.
 */
export function ActionsTimeline({ entries }: { entries: TimelineEntry[] }) {
  const filled = entries.filter((entry) => entry.actions.length);
  if (!filled.length) {
    return (
      <p className="text-muted text-sm">
        As ações registradas nos relatórios aparecem aqui, período a período.
      </p>
    );
  }
  return (
    <ol className="report-timeline">
      {filled.map((entry) => (
        <li className="report-timeline__period" key={`${entry.kind}-${entry.start}`}>
          <h4 className="report-timeline__title">{periodLabel(entry)}</h4>
          <ul className="report-actions">
            {entry.actions.map((action, index) => (
              <li className="report-action" key={`${action.front}-${index}`}>
                <span className="report-action__front">{action.front}</span>
                <span className="report-action__text">{action.action}</span>
                {action.result ? (
                  <span className="report-action__result">Resultado: {action.result}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
