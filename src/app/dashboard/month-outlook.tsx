import { monthTitle } from "@/features/dashboard/month-title";
import type { MonthOutlook } from "@/features/dashboard/outlook";
import { centsToDisplay } from "@/features/mvp/money";

/**
 * Primeira resposta do painel: como o mês deve fechar. Junta o que já passou pela conta com a
 * previsão do resto do mês, e mostra as quatro partes para a conta poder ser refeita.
 */
export function MonthOutlookPanel({ outlook }: { outlook: MonthOutlook }) {
  const { expectedCents, lateInCents, lateOutCents, paidCents, receivedCents, resultCents } =
    outlook;
  const parts = [
    { cents: receivedCents, label: "Já entrou", sign: "positive" },
    { cents: expectedCents.in, label: "Ainda entra", sign: "positive" },
    { cents: paidCents, label: "Já saiu", sign: "negative" },
    { cents: expectedCents.out, label: "Ainda sai", sign: "negative" },
  ] as const;
  const late = [
    { cents: lateInCents, label: "a receber" },
    { cents: lateOutCents, label: "a pagar" },
  ].filter((item) => item.cents > 0);
  return (
    <section
      aria-labelledby="month-outlook-title"
      className="month-outlook"
      data-tone={resultCents >= 0 ? "positive" : "negative"}
    >
      <div className="month-outlook__result">
        <h2 id="month-outlook-title">Resultado previsto de {monthTitle(outlook.month)}</h2>
        <strong data-financial-value>{centsToDisplay(resultCents)}</strong>
        <p>
          {late.length ? (
            <>
              Sem contar os atrasados:{" "}
              {late.map(({ cents, label }, index) => (
                <span key={label}>
                  {index ? " e " : ""}
                  <span data-financial-value>{centsToDisplay(cents)}</span> {label}
                </span>
              ))}
              .
            </>
          ) : (
            "Receita própria menos despesas, até o último dia do mês."
          )}
        </p>
      </div>
      <dl className="month-outlook__parts">
        {parts.map((part) => (
          <div key={part.label}>
            <dt>{part.label}</dt>
            <dd data-financial-value data-tone={part.cents ? part.sign : undefined}>
              {centsToDisplay(part.cents)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
