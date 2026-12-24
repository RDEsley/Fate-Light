import type { Metadata, Route } from "next";
import Link from "next/link";

import { AccountShell } from "@/app/_components/account-shell";
import { PeriodRangePicker } from "@/app/dashboard/period-range-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { ExportMenu } from "@/components/ui/export-menu";
import { Icon, type IconName } from "@/components/ui/icon";
import { SearchInput } from "@/components/ui/search-input";
import { exportOptions } from "@/features/export/options";
import { statementKindLabels } from "@/features/export/statement-export";
import {
  addDays,
  dayLabel,
  formatCurrency,
  formatDatePtBr,
  monthBounds,
} from "@/features/mvp/format";
import {
  loadStatementEntries,
  readStatementParameters,
  statementPeriods,
} from "@/features/statement/load-statement";
import {
  filterStatementEntries,
  groupStatementByDay,
  previousPeriod,
  statementInsights,
  statementKindFilters,
  statementTotals,
  type StatementEntry,
  type StatementKind,
  type StatementShare,
} from "@/features/statement/statement";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

export const metadata: Metadata = { title: "Extrato" };

const kindStyle: Record<StatementKind, { icon: IconName; label: string; sign: string }> = {
  expense: { icon: "trend-down", label: statementKindLabels.expense, sign: "−" },
  income: { icon: "trend-up", label: statementKindLabels.income, sign: "+" },
  outside: { icon: "user", label: statementKindLabels.outside, sign: "" },
  passthrough: { icon: "swap", label: statementKindLabels.passthrough, sign: "" },
};

/**
 * Extrato da empresa (ADR-0041): de onde veio e para onde foi cada real do período, no formato
 * do app do banco — dias, entradas e saídas, saldo do período — mais o que ajuda a ler o número:
 * comparação com o período anterior, de onde veio a receita e para onde foi a despesa.
 */
export default async function StatementPage({
  searchParams,
}: {
  searchParams: Promise<{
    busca?: string;
    from?: string;
    period?: string;
    to?: string;
    type?: string;
  }>;
}) {
  const [parameters, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  const { end, filter, period, query, range, start, today } = readStatementParameters(
    parameters,
    context.workspaceTimezone,
  );

  // "Este mês" compara com o mês anterior inteiro; os outros, com o mesmo número de dias antes.
  const previousRange =
    period === "all"
      ? null
      : period === "month"
        ? monthBounds(new Date(`${addDays(start, -1)}T00:00:00.000Z`))
        : previousPeriod(start, end);
  const [{ entries, error: hasError }, previous] = await Promise.all([
    loadStatementEntries(context, range),
    previousRange ? loadStatementEntries(context, previousRange) : Promise.resolve(null),
  ]);
  const previousEntries = previous && !previous.error ? previous.entries : null;
  const totals = statementTotals(entries);
  const insights = statementInsights(entries, previousEntries);
  const visible = filterStatementEntries(entries, filter, query);
  const days = groupStatementByDay(visible);
  const expenseCount = entries.filter((entry) => entry.kind === "expense").length;
  const delta = insights.previous ? totals.resultCents - insights.previous.resultCents : null;

  const periodHref = (extra: Record<string, string>) => {
    const search = new URLSearchParams({
      ...(period === "custom" ? { from: start, period, to: end } : { period }),
      ...extra,
    });
    return `/extrato?${search.toString()}` as Route;
  };
  const exportSearch = periodHref({
    ...(filter === "all" ? {} : { type: filter }),
    ...(query ? { busca: query } : {}),
  }).slice("/extrato".length);
  const periodLabel = `${period === "all" ? "Desde o primeiro registro" : formatDatePtBr(start)} — ${formatDatePtBr(end)}`;

  return (
    <AccountShell
      actions={
        <div className="flex flex-wrap gap-2">
          <Link className="button button--secondary" href="/cobrancas/conciliar">
            <Icon className="size-4" name="swap" /> Conciliar com o banco
          </Link>
          <ExportMenu options={exportOptions("/extrato", exportSearch)} />
        </div>
      }
      description="Tudo o que entrou e saiu da empresa no período, de onde veio e para onde foi."
      title="Extrato"
    >
      <div className="mb-5 flex flex-col gap-4 rounded-2xl border-2 border-slate-700/10 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
        <PeriodRangePicker
          baseHref="/extrato?period=custom"
          end={end}
          label={periodLabel}
          start={start}
          today={today}
        />
        <nav
          aria-label="Período do extrato"
          className="period-presets grid grid-cols-2 gap-1 rounded-xl bg-[#eef1ed] p-1 sm:flex sm:flex-wrap"
        >
          {statementPeriods.map((option) => (
            <Link
              aria-current={period === option.value ? "page" : undefined}
              className={`${period === option.value ? "border-line-strong text-foreground bg-white shadow-sm" : "text-muted hover:text-foreground"} rounded-lg border border-transparent px-3 py-2 text-center text-xs font-black max-sm:last:col-span-2`}
              href={`/extrato?period=${option.value}` as Route}
              key={option.value}
            >
              {option.label}
            </Link>
          ))}
        </nav>
      </div>

      {hasError ? (
        <div
          className="bg-negative-soft text-negative border-negative/25 mb-5 flex items-start gap-3 rounded-2xl border-2 p-4"
          role="alert"
        >
          <Icon className="mt-0.5 size-5 shrink-0" name="alert" />
          <p>
            <strong className="block">Alguns lançamentos não chegaram.</strong>
            <span className="text-sm">Atualize a página. Os totais podem estar incompletos.</span>
          </p>
        </div>
      ) : null}

      <section aria-label="Saldo do período" className="statement-hero">
        <div className="statement-hero__main">
          <p className="statement-hero__label">Resultado do período</p>
          <p
            className={`statement-hero__value ${totals.resultCents < 0 ? "is-negative" : "is-positive"}`}
            data-financial-value
          >
            {formatCurrency(totals.resultCents / 100)}
          </p>
          <div className="statement-hero__note">
            {delta === null ? (
              <span>Receita própria recebida menos o que saiu da conta da empresa.</span>
            ) : delta === 0 ? (
              <span>Igual ao período anterior.</span>
            ) : (
              <span
                className="statement-hero__delta"
                data-tone={delta > 0 ? "positive" : "negative"}
              >
                <Icon className="size-4 shrink-0" name={delta > 0 ? "trend-up" : "trend-down"} />
                <span>
                  <span data-financial-value>{formatCurrency(Math.abs(delta) / 100)}</span>{" "}
                  {delta > 0 ? "a mais" : "a menos"} que no período anterior
                </span>
              </span>
            )}
            {insights.margin !== null ? (
              <span>Margem de {Math.round(insights.margin * 100)}%</span>
            ) : null}
          </div>
        </div>
        <dl className="statement-hero__flows">
          <div>
            <dt>
              <Icon className="text-positive size-4" name="trend-up" /> Entrou
            </dt>
            <dd className="text-positive" data-financial-value>
              {formatCurrency(totals.incomeCents / 100)}
            </dd>
            <dd className="statement-hero__count">
              {insights.incomeCount} {insights.incomeCount === 1 ? "recebimento" : "recebimentos"}
            </dd>
          </div>
          <div>
            <dt>
              <Icon className="text-negative size-4" name="trend-down" /> Saiu
            </dt>
            <dd className="text-negative" data-financial-value>
              {formatCurrency(totals.expenseCents / 100)}
            </dd>
            <dd className="statement-hero__count">
              {expenseCount} {expenseCount === 1 ? "pagamento" : "pagamentos"}
            </dd>
          </div>
        </dl>
      </section>

      {/* Só aparece o que teve movimento: zerados, os dois cartões eram só explicação. */}
      {totals.passthroughCents || totals.outsideCents ? (
        <div className="statement-aside-grid">
          {totals.passthroughCents ? (
            <AsideCard
              cents={totals.passthroughCents}
              description="Verba de mídia e repasses: dinheiro do cliente, não receita."
              href={periodHref({ type: "aside" })}
              icon="swap"
              title="Passou pela conta"
            />
          ) : null}
          {totals.outsideCents ? (
            <AsideCard
              cents={totals.outsideCents}
              description="Despesas pagas com dinheiro pessoal, empréstimo ou por outra pessoa."
              href={periodHref({ type: "aside" })}
              icon="user"
              title="Pago por fora"
            />
          ) : null}
        </div>
      ) : null}

      <div className="statement-layout">
        <section aria-labelledby="statement-list-title" className="panel-card statement-list">
          <div className="statement-list__head">
            <h2 id="statement-list-title">Lançamentos</h2>
            <form
              action="/extrato"
              aria-label="Buscar no extrato"
              className="statement-filters"
              method="get"
              role="search"
            >
              {period === "custom" ? (
                <>
                  <input name="from" type="hidden" value={start} />
                  <input name="to" type="hidden" value={end} />
                </>
              ) : null}
              <input name="period" type="hidden" value={period} />
              <input name="type" type="hidden" value={filter} />
              <label className="sr-only" htmlFor="statement-search">
                Buscar no extrato
              </label>
              <Icon className="statement-filters__icon size-4" name="search" />
              <SearchInput
                className="statement-filters__search"
                defaultValue={query}
                id="statement-search"
                name="busca"
                placeholder="Buscar cliente, despesa, categoria…"
              />
            </form>
          </div>
          <div aria-label="Filtrar lançamentos" className="filter-pills" role="group">
            {statementKindFilters.map((option) => (
              <Link
                aria-current={filter === option.value ? "true" : undefined}
                className="statement-filter-link"
                data-active={filter === option.value ? "true" : undefined}
                href={periodHref({
                  ...(option.value === "all" ? {} : { type: option.value }),
                  ...(query ? { busca: query } : {}),
                })}
                key={option.value}
              >
                {option.label}
              </Link>
            ))}
          </div>

          {days.length ? (
            <ol className="statement-days">
              {days.map((day) => (
                <li key={day.date}>
                  <div className="statement-day__head">
                    <span>{dayLabel(day.date, today)}</span>
                    {day.netCents ? (
                      <span
                        className={day.netCents > 0 ? "text-positive" : "text-negative"}
                        data-financial-value
                      >
                        {day.netCents > 0 ? "+" : "−"}
                        {formatCurrency(Math.abs(day.netCents) / 100)}
                      </span>
                    ) : null}
                  </div>
                  <ul className="statement-entries">
                    {day.entries.map((entry) => (
                      <EntryRow entry={entry} key={entry.id} />
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState
              action={
                entries.length ? (
                  <Link className="button button--secondary button--small" href={periodHref({})}>
                    Limpar filtros
                  </Link>
                ) : null
              }
              icon={entries.length ? "search" : "table"}
              title={entries.length ? "Nenhum lançamento com esses filtros" : "Nada neste período"}
            >
              {entries.length
                ? "Tente outra busca ou veja todos os lançamentos do período."
                : "Nada entrou nem saiu. Escolha outro período acima."}
            </EmptyState>
          )}
        </section>

        <aside aria-label="Leitura do período" className="statement-insights">
          <InsightRanking
            empty="Nenhum recebimento no período."
            icon="trend-up"
            items={insights.topClients}
            title="De onde veio"
            tone="positive"
          />
          {insights.topClients[0] &&
          insights.topClients[0].share >= 0.5 &&
          insights.topClients.length > 1 ? (
            <p className="statement-tip">
              <Icon className="size-4" name="alert" />
              {insights.topClients[0].label} respondeu por{" "}
              {Math.round(insights.topClients[0].share * 100)}% da receita. Depender de um cliente
              só é um risco a acompanhar.
            </p>
          ) : null}
          <InsightRanking
            empty="Nenhuma saída da conta da empresa no período."
            icon="trend-down"
            items={insights.topCategories}
            title="Para onde foi"
            tone="negative"
          />
          <section className="panel-card statement-facts">
            <h2>
              <Icon className="size-4" name="dashboard" /> Em números
            </h2>
            <dl>
              <div>
                <dt>Média por recebimento</dt>
                <dd data-financial-value>{formatCurrency(insights.averageIncomeCents / 100)}</dd>
              </div>
              {insights.biggestExpense ? (
                <div>
                  <dt>Maior saída</dt>
                  <dd>
                    <span data-financial-value>
                      {formatCurrency(insights.biggestExpense.cents / 100)}
                    </span>
                    <small>{insights.biggestExpense.title}</small>
                  </dd>
                </div>
              ) : null}
              {insights.personalFromCompanyCents ? (
                <div>
                  <dt>Pessoal e repasses pagos pela empresa</dt>
                  <dd data-financial-value>
                    {formatCurrency(insights.personalFromCompanyCents / 100)}
                  </dd>
                </div>
              ) : null}
              {insights.previous ? (
                <div>
                  <dt>Período anterior</dt>
                  <dd>
                    <span data-financial-value>
                      {formatCurrency(insights.previous.resultCents / 100)}
                    </span>
                    <small>
                      <span data-financial-value>
                        {formatCurrency(insights.previous.incomeCents / 100)}
                      </span>{" "}
                      entrou ·{" "}
                      <span data-financial-value>
                        {formatCurrency(insights.previous.expenseCents / 100)}
                      </span>{" "}
                      saiu
                    </small>
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>
          {insights.loans.length ? (
            <section className="panel-card statement-facts">
              <h2>
                <Icon className="size-4" name="users" /> Pago com empréstimo
              </h2>
              <p className="text-muted text-xs">
                Dinheiro que outra pessoa emprestou para pagar despesas no período.
              </p>
              <dl>
                {insights.loans.map((loan) => (
                  <div key={loan.label}>
                    <dt>{loan.label.replace(/^Empréstimo de /, "")}</dt>
                    <dd data-financial-value>{formatCurrency(loan.cents / 100)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
        </aside>
      </div>
    </AccountShell>
  );
}

function EntryRow({ entry }: { entry: StatementEntry }) {
  const style = kindStyle[entry.kind];
  return (
    <li>
      <Link className="statement-entry" data-kind={entry.kind} href={entry.href as Route}>
        <span aria-hidden="true" className="statement-entry__icon">
          <Icon className="size-4" name={style.icon} />
        </span>
        <span className="statement-entry__text">
          <strong>{entry.title}</strong>
          <small>{entry.subtitle || style.label}</small>
          {entry.note ? <small className="statement-entry__note">{entry.note}</small> : null}
        </span>
        <span className="statement-entry__amount" data-financial-value>
          <span className="sr-only">{style.label}: </span>
          {style.sign}
          {formatCurrency(entry.cents / 100)}
        </span>
      </Link>
    </li>
  );
}

function AsideCard({
  cents,
  description,
  href,
  icon,
  title,
}: {
  cents: number;
  description: string;
  href: Route;
  icon: IconName;
  title: string;
}) {
  return (
    <Link className="cartoon-card statement-aside" href={href}>
      <span aria-hidden="true" className="statement-aside__icon">
        <Icon className="size-4" name={icon} />
      </span>
      <span>
        <span className="statement-aside__title">
          {title} <span className="statement-aside__badge">fora do saldo</span>
        </span>
        <strong data-financial-value>{formatCurrency(cents / 100)}</strong>
        <small>{description}</small>
      </span>
    </Link>
  );
}

function InsightRanking({
  empty,
  icon,
  items,
  title,
  tone,
}: {
  empty: string;
  icon: IconName;
  items: StatementShare[];
  title: string;
  tone: "negative" | "positive";
}) {
  return (
    <section className="panel-card statement-ranking" data-tone={tone}>
      <h2>
        <Icon className="size-4" name={icon} /> {title}
      </h2>
      {items.length ? (
        <ol>
          {items.map((item) => (
            <li key={item.label}>
              <span className="statement-ranking__label">
                <span className="truncate">{item.label}</span>
                <span data-financial-value>{formatCurrency(item.cents / 100)}</span>
              </span>
              <span aria-hidden="true" className="statement-ranking__bar">
                <span style={{ width: `${Math.max(4, Math.round(item.share * 100))}%` }} />
              </span>
              <span className="sr-only">{Math.round(item.share * 100)}% do total</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted text-sm">{empty}</p>
      )}
    </section>
  );
}
