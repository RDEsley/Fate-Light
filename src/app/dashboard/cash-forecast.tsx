import type { Route } from "next";
import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import type { CashForecast } from "@/features/dashboard/forecast";
import { centsToDisplay } from "@/features/mvp/money";

const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });
const monthWithYear = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  timeZone: "UTC",
  year: "numeric",
});

function monthLabel(month: string, index: number, currentYear: string) {
  const date = new Date(`${month}T12:00:00.000Z`);
  const name =
    month.slice(0, 4) === currentYear ? monthName.format(date) : monthWithYear.format(date);
  const capitalized = name.charAt(0).toUpperCase() + name.slice(1);
  return index === 0 ? `${capitalized} (restante do mês)` : capitalized;
}

/**
 * Entra, sai e saldo dos próximos meses. É projeção, não lançamento (ADR-0035): os números juntam
 * o que já está lançado com o que serviços e despesas recorrentes ainda vão gerar, e o "ainda não
 * lançado" de cada mês diz quanto do total é estimativa.
 */
export function CashForecastPanel({
  forecast,
  variableRevenue = null,
}: {
  forecast: CashForecast;
  /** Faixa mensal dos produtos próprios (ADR-0043): estimativa à parte, fora dos totais. */
  variableRevenue?: { highCents: number; lowCents: number } | null;
}) {
  const currentYear = forecast.months[0]?.month.slice(0, 4) ?? "";
  const { overdue, stalledServiceClientIds, undatedInCents } = forecast;
  const stalledCount = stalledServiceClientIds.length;
  const stalledClients = new Set(stalledServiceClientIds);
  const outside = [
    overdue.inCents
      ? {
          href: "/cobrancas?state=overdue",
          amount: centsToDisplay(overdue.inCents),
          text: "de receita própria em atraso",
        }
      : null,
    overdue.outCents
      ? {
          href: "/despesas?due=overdue",
          amount: centsToDisplay(overdue.outCents),
          text: "a pagar em atraso",
        }
      : null,
    undatedInCents
      ? {
          href: "/cobrancas?state=undated",
          amount: centsToDisplay(undatedInCents),
          text: "em cobranças sem data",
        }
      : null,
    stalledCount
      ? {
          // Um cliente só: a ficha dele, onde está o "Gerar próxima cobrança".
          href:
            stalledClients.size === 1
              ? `/clientes/${[...stalledClients][0]}#servicos`
              : "/clientes",
          amount: null,
          text:
            stalledCount === 1
              ? "1 serviço ativo sem cobrança pendente"
              : `${stalledCount} serviços ativos sem cobrança pendente`,
        }
      : null,
  ].filter((item) => item !== null);

  return (
    <section aria-labelledby="cash-forecast-title" className="panel-card mt-5">
      <div className="section-heading">
        <span className="section-heading__icon bg-brand-soft text-brand-strong">
          <Icon name="calendar" />
        </span>
        <div>
          <h2 id="cash-forecast-title">Previsão de caixa</h2>
          <p>
            Receita própria e despesas dos próximos meses: o que já está lançado e o que serviços
            ativos e despesas recorrentes ainda vão gerar. É uma projeção; nada aqui vira
            lançamento.
          </p>
        </div>
      </div>
      <ol className="cash-forecast">
        {forecast.months.map((month, index) => {
          const estimated = month.projectedRevenueCents || month.projectedExpenseCents;
          return (
            <li className="cash-forecast__month" key={month.month}>
              <h3>{monthLabel(month.month, index, currentYear)}</h3>
              <dl>
                <div>
                  <dt>Entra</dt>
                  <dd data-financial-value data-tone="positive">
                    {centsToDisplay(month.inCents)}
                  </dd>
                </div>
                <div>
                  <dt>Sai</dt>
                  <dd data-financial-value data-tone="negative">
                    {centsToDisplay(month.outCents)}
                  </dd>
                </div>
                <div className="cash-forecast__balance">
                  <dt>Saldo</dt>
                  <dd
                    data-financial-value
                    data-tone={month.balanceCents >= 0 ? "positive" : "negative"}
                  >
                    {centsToDisplay(month.balanceCents)}
                  </dd>
                </div>
              </dl>
              {estimated ? (
                <p className="cash-forecast__note">
                  Ainda não lançado:{" "}
                  <span data-financial-value>
                    {[
                      month.projectedRevenueCents
                        ? `entra ${centsToDisplay(month.projectedRevenueCents)}`
                        : null,
                      month.projectedExpenseCents
                        ? `sai ${centsToDisplay(month.projectedExpenseCents)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      {variableRevenue?.highCents ? (
        <p className="helper-note mt-3">
          <Icon className="size-4 shrink-0" name="trend-up" />
          <span>
            Produtos próprios renderam entre{" "}
            <strong data-financial-value>{centsToDisplay(variableRevenue.lowCents)}</strong> e{" "}
            <strong data-financial-value>{centsToDisplay(variableRevenue.highCents)}</strong> por
            mês nos últimos meses. Como o valor varia, ele fica fora dos totais acima.{" "}
            <Link href={"/produtos" as Route}>Ver produtos</Link>
          </span>
        </p>
      ) : null}
      {outside.length ? (
        <p className="cash-forecast__outside">
          <Icon className="size-4 shrink-0" name="info" />
          <span>
            Fora da previsão:{" "}
            {outside.map((item, index) => (
              <span key={item.href}>
                {index ? (index === outside.length - 1 ? " e " : ", ") : null}
                <Link href={item.href as Route}>
                  {item.amount ? (
                    <>
                      <span data-financial-value>{item.amount}</span>{" "}
                    </>
                  ) : null}
                  {item.text}
                </Link>
              </span>
            ))}
            .
          </span>
        </p>
      ) : null}
    </section>
  );
}
