import { Icon } from "@/components/ui/icon";
import type { TrendPoint } from "@/features/dashboard/trend";
import { formatCurrency } from "@/features/mvp/format";

const compact = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 1,
  notation: "compact",
});

function money(cents: number) {
  return formatCurrency(cents / 100);
}

/** "2,9 mil", "-850": cabe na coluna estreita do celular; o valor exato está na dica e na tabela. */
function compactMoney(cents: number) {
  return compact.format(cents / 100);
}

/**
 * Receita própria recebida e despesas pagas dos últimos meses, lado a lado. Responde o que os
 * cartões do período não respondem: se o mês está melhor ou pior que os anteriores. As barras
 * são decorativas para leitores de tela; a tabela logo abaixo traz os mesmos números.
 */
export function TrendChart({
  description = "Receita própria recebida e despesas pagas, mês a mês.",
  mediaPeriodCents,
  points,
}: {
  description?: string;
  /** Verba de mídia e repasses do período escolhido no topo, mostrada à parte. */
  mediaPeriodCents?: number;
  points: TrendPoint[];
}) {
  const max = Math.max(1, ...points.flatMap((point) => [point.revenueCents, point.expensesCents]));
  const height = (cents: number) => (cents ? Math.max(2, Math.round((cents / max) * 100)) : 0);
  const empty = points.every((point) => !point.revenueCents && !point.expensesCents);

  return (
    <section aria-labelledby="trend-title" className="panel-card">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="section-heading">
          <span className="section-heading__icon bg-violet-soft text-violet">
            <Icon name="dashboard" />
          </span>
          <div>
            <h2 id="trend-title">Últimos {points.length} meses</h2>
            <p>{description}</p>
          </div>
        </div>
        <ul aria-hidden="true" className="trend-legend">
          <li>
            <span className="trend-legend__swatch trend-legend__swatch--revenue" /> Receita própria
          </li>
          <li>
            <span className="trend-legend__swatch trend-legend__swatch--expense" /> Despesas pagas
          </li>
        </ul>
      </div>

      {empty ? (
        <p className="text-muted mt-6 text-sm">
          Ainda não há recebimentos nem despesas pagas nestes meses.
        </p>
      ) : (
        <div aria-hidden="true" className="trend-chart">
          {points.map((point) => {
            const result = point.revenueCents - point.expensesCents;
            return (
              <div className="trend-chart__month" key={point.start}>
                <div className="trend-chart__bars">
                  <span
                    className="trend-chart__bar trend-chart__bar--revenue"
                    style={{ height: `${height(point.revenueCents)}%` }}
                  />
                  <span
                    className="trend-chart__bar trend-chart__bar--expense"
                    style={{ height: `${height(point.expensesCents)}%` }}
                  />
                </div>
                <span className="trend-chart__label">{point.label}</span>
                <span
                  className="trend-chart__result"
                  data-financial-value
                  data-negative={result < 0 ? "true" : undefined}
                >
                  {compactMoney(result)}
                </span>
                <span className="trend-chart__tip">
                  <strong>{point.longLabel}</strong>
                  <span>
                    Receita <span data-financial-value>{money(point.revenueCents)}</span>
                  </span>
                  <span>
                    Despesas <span data-financial-value>{money(point.expensesCents)}</span>
                  </span>
                  <span>
                    Resultado <span data-financial-value>{money(result)}</span>
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      )}
      {empty ? null : (
        <p className="text-muted mt-2 text-xs">
          Embaixo de cada mês, o resultado: receita menos despesas.
        </p>
      )}

      {/* A tabela vai dentro de um bloco oculto: com `sr-only` nela mesma, a tabela ignora a
          largura de 1 px e alarga a página no celular. */}
      <div className="sr-only">
        <table>
          <caption>Receita própria, despesas pagas e resultado por mês</caption>
          <thead>
            <tr>
              <th scope="col">Mês</th>
              <th scope="col">Receita própria</th>
              <th scope="col">Despesas pagas</th>
              <th scope="col">Resultado</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.start}>
                <th scope="row">{point.longLabel}</th>
                <td>{money(point.revenueCents)}</td>
                <td>{money(point.expensesCents)}</td>
                <td>{money(point.revenueCents - point.expensesCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {mediaPeriodCents === undefined ? null : (
        <p className="helper-note mt-5">
          <Icon className="size-4 shrink-0" name="alert" />
          <span>
            Verba de mídia e repasses do período:{" "}
            <strong data-financial-value>{money(mediaPeriodCents)}</strong>. Ficam separados e não
            compõem o resultado da empresa.
          </span>
        </p>
      )}
    </section>
  );
}
