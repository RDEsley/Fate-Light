import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { AccountShell } from "@/app/_components/account-shell";
import { Icon, type IconName } from "@/components/ui/icon";
import {
  addDays,
  dashboardPeriodBounds,
  formatCurrency,
  formatDatePtBr,
  isoDateInTimeZone,
  parseCustomRange,
  type DashboardPeriod,
} from "@/features/mvp/format";
import { getAttentionItems, preloadAttentionItems } from "@/features/alerts/attention";
import { toAlertRows } from "@/features/alerts/board";
import { attentionBreakdown, describeAttentionBreakdown } from "@/features/alerts/breakdown";
import { agendaMoney } from "@/features/dashboard/agenda-money";
import { cashForecast } from "@/features/dashboard/forecast";
import { monthOutlook } from "@/features/dashboard/outlook";
import { spreadAdjustment, spreadEntries, spreadFrequencies } from "@/features/dashboard/spread";
import { loadVariableRevenue } from "@/features/products/load";
import { recentMonths, trendPoint } from "@/features/dashboard/trend";
import { persistedToCents } from "@/features/mvp/money";
import { periodInstants } from "@/features/search/list-period";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { AttentionAgenda } from "./attention-agenda";
import { CashForecastPanel } from "./cash-forecast";
import { MonthOutlookPanel } from "./month-outlook";
import { PeriodRangePicker } from "./period-range-picker";
import { TrendChart } from "./trend-chart";

export const metadata: Metadata = { title: "Visão geral" };

const periods = [
  { label: "Todo o período", value: "all" },
  { label: "7 dias", value: "7d" },
  { label: "30 dias", value: "30d" },
  { label: "90 dias", value: "90d" },
  { label: "Este mês", value: "month" },
] as const;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; period?: string; spread?: string; to?: string }>;
}) {
  const [{ from, period: requestedPeriod, spread: spreadParameter, to }, context] =
    await Promise.all([searchParams, requireWorkspaceContext()]);
  preloadAttentionItems(context);
  const customRange = requestedPeriod === "custom" ? parseCustomRange(from, to) : null;
  const period: DashboardPeriod = customRange
    ? "custom"
    : periods.some(({ value }) => value === requestedPeriod)
      ? (requestedPeriod as DashboardPeriod)
      : "month";
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const { dueEnd, end, start } = dashboardPeriodBounds(period, today, customRange);
  const nextWeek = addDays(today, 7);
  const nextMonth = addDays(today, 30);
  const spreading = spreadParameter === "1";
  const summaryRequest = (periodStart: string, periodEnd = end, periodDueEnd = dueEnd) =>
    context.supabase
      .rpc("dashboard_financial_summary", {
        p_due_end: periodDueEnd,
        p_end: periodEnd,
        p_next_month: nextMonth,
        p_next_week: nextWeek,
        p_start: periodStart,
        p_today: today,
        p_workspace_id: context.workspaceId,
      })
      .maybeSingle();
  // Tendência: a mesma soma do resumo, um mês civil por vez. Uma fonte só para receita e
  // despesa: o gráfico nunca contradiz os cartões do período.
  const months = recentMonths(today);
  // Valores da agenda: tudo o que está aberto até daqui a sete dias, sem o corte de 50 por
  // tipo da lista de alertas, para o total não ficar menor do que Cobranças e Despesas mostram.
  const agendaRequest = Promise.all([
    fetchAllRows((from, to) =>
      context.supabase
        .from("charges")
        .select("id, client_id, due_date, gross_total, client_services(status)")
        .eq("workspace_id", context.workspaceId)
        .eq("status", "pending")
        .lte("due_date", nextWeek)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      context.supabase
        .from("expenses")
        .select("id, amount, due_date")
        .eq("workspace_id", context.workspaceId)
        .eq("status", "pending")
        .lte("due_date", nextWeek)
        .order("id")
        .range(from, to),
    ),
  ]);
  // Previsão de caixa: pendentes, serviços ativos e despesas que fazem parte de série ativa.
  // Leitura pura; a projeção é calculada aqui e nada é gravado (ADR-0035).
  const forecastRequest = Promise.all([
    fetchAllRows((from, to) =>
      context.supabase
        .from("charges")
        .select(
          "id, due_date, company_revenue, additional_fee, additional_fee_is_revenue, billing_day, client_service_id, client_services(status)",
        )
        .eq("workspace_id", context.workspaceId)
        .eq("status", "pending")
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      context.supabase
        .from("client_services")
        .select(
          "id, client_id, status, billing_type, next_due_date, company_revenue, additional_fee, additional_fee_is_revenue, promotional_price, promotional_cycles, promotional_cycles_used, clients(commercial_status)",
        )
        .eq("workspace_id", context.workspaceId)
        .eq("status", "active")
        .neq("billing_type", "single")
        .order("id")
        .range(from, to),
    ),
    // Pendentes e séries ativas em duas consultas: a pendente de uma série vem nas duas e é
    // juntada pelo `id` abaixo, para não ser contada duas vezes.
    ...[
      { column: "status", value: "pending" },
      { column: "recurrence_active", value: true },
    ].map(({ column, value }) =>
      fetchAllRows((from, to) =>
        context.supabase
          .from("expenses")
          .select(
            "id, amount, due_date, status, billing_day, recurrence_group_id, recurrence_active, recurrence_frequency",
          )
          .eq("workspace_id", context.workspaceId)
          .eq("paid_by_company", true)
          .eq(column, value)
          .order("id")
          .range(from, to),
      ),
    ),
  ]);
  // ADR-0037: despesas pagas e resultado contam tudo o que saiu da conta da empresa. A natureza
  // (pessoal, repasse) só informa: esta consulta separa essas partes para a legenda do cartão.
  const paidInstants = periodInstants(
    { end, start: period === "all" ? null : start },
    context.workspaceTimezone,
  );
  // Despesas que cobrem vários meses, só quando a visão diluída está ligada (ADR-0042).
  const spreadRequest = spreading
    ? fetchAllRows((from, to) =>
        context.supabase
          .from("expenses")
          .select(
            "id, amount, company_paid_amount, due_date, paid_at, paid_by_company, recurrence_frequency",
          )
          .eq("workspace_id", context.workspaceId)
          .eq("status", "paid")
          .in("recurrence_frequency", [...spreadFrequencies])
          .order("id")
          .range(from, to),
      )
    : null;
  const variableRevenueRequest = loadVariableRevenue(context, today);
  const breakdownRequest = fetchAllRows((from, to) => {
    let request = context.supabase
      .from("expenses")
      .select("id, amount, expense_scope, paid_by_company, company_paid_amount")
      .eq("workspace_id", context.workspaceId)
      .eq("status", "paid")
      .neq("expense_scope", "company");
    if (paidInstants.gte) request = request.gte("paid_at", paidInstants.gte);
    if (paidInstants.lt) request = request.lt("paid_at", paidInstants.lt);
    return request.order("id").range(from, to);
  });
  const [
    { data: summary, error: summaryError },
    { data: openSummary, error: openSummaryError },
    ...monthResults
  ] = await Promise.all([
    summaryRequest(start),
    // O pendente do período deixava de fora o que venceu antes dele: cobrança atrasada de
    // setembro sumia de "Este mês" e o painel mostrava menos a receber do que Cobranças.
    // A mesma soma, sem o início do período, traz tudo o que segue aberto até o fim dele.
    summaryRequest("0001-01-01"),
    ...months.map((month) => summaryRequest(month.start, month.end, month.end)),
  ]);
  const variableRevenue = await variableRevenueRequest;
  const spread = await spreadRequest;
  const spreadRows = spreadEntries(spread?.data ?? [], context.workspaceTimezone);
  const trend = months.map((month, index) => {
    const point = trendPoint(month, monthResults[index]?.data ?? null);
    return {
      ...point,
      expensesCents: point.expensesCents + spreadAdjustment(spreadRows, month.start, month.end),
    };
  });
  const currentMonth = months.length - 1;
  const trendError = monthResults.some((result) => result.error);

  // Tudo em centavos inteiros (ADR-0005): o resultado é uma subtração de reais, e ponto
  // flutuante deixava resíduo — o mesmo cuidado que o pendente "de antes" já tinha.
  const ownReceivedCents = persistedToCents(summary?.own_received ?? 0) ?? 0;
  const ownReceived = ownReceivedCents / 100;
  const ownPending = (persistedToCents(openSummary?.own_pending ?? 0) ?? 0) / 100;
  // Diferença em centavos inteiros: subtrair reais em ponto flutuante deixava resíduo.
  const carriedPending =
    Math.max(
      0,
      (persistedToCents(openSummary?.own_pending ?? 0) ?? 0) -
        (persistedToCents(summary?.own_pending ?? 0) ?? 0),
    ) / 100;
  const mediaPeriodCents = persistedToCents(summary?.media_period ?? 0) ?? 0;
  const expensesPaidCents =
    (persistedToCents(summary?.expenses_paid ?? 0) ?? 0) + spreadAdjustment(spreadRows, start, end);
  const expensesPaid = expensesPaidCents / 100;
  const result = (ownReceivedCents - expensesPaidCents) / 100;
  const { data: breakdownRows, error: breakdownError } = await breakdownRequest;
  const scopeCents = (scope: string) =>
    breakdownError
      ? 0
      : (breakdownRows ?? [])
          .filter((row) => row.expense_scope === scope)
          // A mesma regra do banco (ADR-0041): a parte dividida, senão o valor pela marca.
          .reduce(
            (total, row) =>
              total +
              (persistedToCents(
                row.company_paid_amount ?? (row.paid_by_company ? row.amount : 0),
              ) ?? 0),
            0,
          );
  const personalPaidCents = scopeCents("personal");
  const thirdPartyPaidCents = scopeCents("third_party");
  // O número do topo é o mesmo da tela Alertas (e do sino): antes o painel somava só
  // vencidos e os próximos 7 dias, sem lembretes nem reajustes, e os dois números divergiam.
  // A busca já foi disparada por preloadAttentionItems; aqui só reaproveita o resultado.
  const [
    attention,
    [agendaCharges, agendaExpenses],
    [forecastCharges, forecastServices, pendingExpenses, seriesExpenses],
  ] = await Promise.all([getAttentionItems(context), agendaRequest, forecastRequest]);
  const forecastError = Boolean(
    forecastCharges.error ||
    forecastServices.error ||
    pendingExpenses.error ||
    seriesExpenses.error,
  );
  const forecast = forecastError
    ? null
    : cashForecast({
        charges: forecastCharges.data,
        expenses: [
          ...new Map(
            [...pendingExpenses.data, ...seriesExpenses.data].map((row) => [row.id, row]),
          ).values(),
        ],
        services: forecastServices.data,
        today,
      });
  // Sempre o mês atual e os pagamentos reais, sem a visão diluída nem o período escolhido.
  const settledMonth = monthResults[currentMonth];
  const outlook =
    forecast && settledMonth && !settledMonth.error
      ? monthOutlook(trendPoint(months[currentMonth], settledMonth.data ?? null), forecast)
      : null;
  const money =
    agendaCharges.error || agendaExpenses.error
      ? null
      : agendaMoney(agendaCharges.data, agendaExpenses.data, today);
  const attentionTotal = attention.total;
  // A divisão sai da mesma lista de Alertas: as partes sempre somam o total do título.
  const attentionParts = attentionBreakdown(attention, today);
  const attentionSummary = `${describeAttentionBreakdown(attentionParts)}.`;
  // A agenda mostra o que já venceu e o que vence nesta semana; o resto fica na central.
  // A agenda é de prazos: o que vence adiante e o que não tem data ficam na central de alertas.
  const agendaRows = toAlertRows(attention.items, today).filter(
    (row) => row.bucket === "overdue" || row.bucket === "week",
  );
  const hasError = Boolean(
    summaryError ||
    openSummaryError ||
    trendError ||
    forecastError ||
    breakdownError ||
    spread?.error,
  );
  // Os cartões abrem a lista no mesmo recorte que somaram. "Todo o período" não tem início, e o
  // pendente é "aberto até o fim do período", sem início também.
  const periodQuery = period === "all" ? "" : `&from=${start}&to=${end}`;
  const pendingQuery = period === "all" ? "" : `&to=${dueEnd}`;
  const spreadQuery = spreading ? "&spread=1" : "";
  const customQuery = period === "custom" ? `&from=${start}&to=${end}` : "";
  const firstName = context.fullName.trim().split(/\s+/)[0] || context.fullName;

  return (
    <AccountShell
      description={`Você está em ${context.workspaceName}. Veja o que precisa de ação e como o período está se comportando.`}
      title={`Olá, ${firstName}!`}
    >
      {hasError ? (
        <div
          className="bg-negative-soft text-negative border-negative/25 mb-5 flex items-start gap-3 rounded-2xl border-2 p-4"
          role="alert"
        >
          <Icon className="mt-0.5 size-5 shrink-0" name="alert" />
          <div>
            <strong className="block">Alguns dados não chegaram.</strong>
            <p className="mt-1 text-sm">Atualize a página. Se continuar, verifique sua conexão.</p>
          </div>
        </div>
      ) : null}

      <div>
        {outlook ? <MonthOutlookPanel outlook={outlook} /> : null}
        <AttentionAgenda
          money={money}
          rows={agendaRows}
          summary={attentionSummary}
          total={attentionTotal}
        />

        <div className="mt-5 mb-3 flex flex-col gap-4 rounded-2xl border-2 border-slate-700/10 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
          <PeriodRangePicker
            baseHref={`/dashboard?period=custom${spreadQuery}`}
            end={end}
            label={`${period === "all" ? "Desde o primeiro registro" : formatDatePtBr(start)} — ${formatDatePtBr(end)}`}
            start={start}
            today={today}
          />
          <nav
            aria-label="Período do dashboard"
            className="period-presets grid grid-cols-2 gap-1 rounded-xl bg-[#eef1ed] p-1 sm:flex sm:flex-wrap"
          >
            {periods.map((option) => (
              <Link
                aria-current={period === option.value ? "page" : undefined}
                className={`${period === option.value ? "border-line-strong text-foreground bg-white shadow-sm" : "text-muted hover:text-foreground"} rounded-lg border border-transparent px-3 py-2 text-center text-xs font-black max-sm:last:col-span-2`}
                href={`/dashboard?period=${option.value}${spreadQuery}` as Route}
                key={option.value}
              >
                {option.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="dashboard-view-toggle">
          <Link
            aria-pressed={spreading}
            className="service-action service-action--toggle"
            href={
              `/dashboard?period=${period}${customQuery}${spreading ? "" : "&spread=1"}` as Route
            }
            role="button"
            scroll={false}
          >
            <Icon className="size-4" name={spreading ? "check" : "calendar"} /> Diluir despesas não
            mensais
          </Link>
          {spreading ? (
            <span role="status">
              Despesas anuais, semestrais, trimestrais e bimestrais divididas pelos meses que
              cobrem. O <Link href="/extrato">extrato</Link> segue com os pagamentos reais.
            </span>
          ) : null}
        </div>

        <section
          aria-label="Resumo financeiro"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
          data-animate="stagger"
        >
          <KpiCard
            href={`/cobrancas?state=paid${periodQuery}` as Route}
            icon="arrow-up"
            label="Receita própria recebida"
            tone="positive"
            value={formatCurrency(ownReceived)}
            helper="Caixa · pagamentos confirmados"
          />
          <KpiCard
            href={`/cobrancas?state=pending${pendingQuery}` as Route}
            icon="receipt"
            label="Receita própria pendente"
            tone="warning"
            value={formatCurrency(ownPending)}
            helper={
              carriedPending > 0 ? (
                <>
                  Abertas até o fim do período ·{" "}
                  <span data-financial-value>{formatCurrency(carriedPending)}</span> vêm de antes
                </>
              ) : (
                "Abertas até o fim do período · sem verba de mídia"
              )
            }
          />
          <KpiCard
            href={`/despesas?state=paid${periodQuery}` as Route}
            icon="arrow-down"
            label="Despesas pagas"
            tone="negative"
            value={formatCurrency(expensesPaid)}
            helper={
              personalPaidCents || thirdPartyPaidCents ? (
                <>
                  Saíram da conta · inclui{" "}
                  {[
                    personalPaidCents ? (
                      <span key="personal">
                        <span data-financial-value>{formatCurrency(personalPaidCents / 100)}</span>{" "}
                        pessoais
                      </span>
                    ) : null,
                    thirdPartyPaidCents ? (
                      <span key="third">
                        <span data-financial-value>
                          {formatCurrency(thirdPartyPaidCents / 100)}
                        </span>{" "}
                        de repasses
                      </span>
                    ) : null,
                  ]
                    .filter(Boolean)
                    .flatMap((part, index) => (index ? [" e ", part] : [part]))}
                </>
              ) : spreading ? (
                "Não mensais diluídas por mês"
              ) : (
                "Tudo o que saiu da conta da empresa"
              )
            }
          />
          <KpiCard
            href={
              `/extrato?period=${period}${period === "custom" ? `&from=${start}&to=${end}` : ""}` as Route
            }
            icon={result >= 0 ? "sparkles" : "alert"}
            label="Resultado gerencial"
            tone={result >= 0 ? "positive" : "negative"}
            value={formatCurrency(result)}
            helper="Receita própria menos o que saiu da conta · ver extrato"
            prominent
          />
        </section>

        {forecast ? (
          <CashForecastPanel forecast={forecast} variableRevenue={variableRevenue} />
        ) : null}

        <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(20rem,.65fr)]">
          <TrendChart mediaPeriodCents={mediaPeriodCents} points={trend} />

          <section className="panel-card">
            <div className="section-heading">
              <span className="section-heading__icon bg-brand-soft text-brand-strong">
                <Icon name="plus" />
              </span>
              <div>
                <h2>Ações rápidas</h2>
                <p>Atalhos para a rotina de hoje.</p>
              </div>
            </div>
            <div className="mt-5 grid gap-2" data-animate="stagger">
              <QuickAction href="/clientes/novo" icon="users" label="Novo cliente" color="brand" />
              <QuickAction
                href={"/cobrancas?action=new-charge#nova-cobranca" as Route}
                icon="receipt"
                label="Nova cobrança"
                color="warning"
              />
              {/* Os atalhos chegam com o formulário aberto, como "Nova cobrança". */}
              <QuickAction
                href={"/despesas?action=new-expense#nova-despesa" as Route}
                icon="wallet"
                label="Nova despesa"
                color="negative"
              />
              <QuickAction
                href={"/dominios?action=new-domain#novo-dominio" as Route}
                icon="globe"
                label="Acompanhar domínio"
                color="violet"
              />
            </div>
          </section>
        </div>
      </div>
    </AccountShell>
  );
}

function KpiCard({
  helper,
  href,
  icon,
  label,
  prominent,
  tone,
  value,
}: {
  helper: ReactNode;
  href: Route;
  icon: IconName;
  label: string;
  prominent?: boolean;
  tone: "negative" | "positive" | "warning";
  value: string;
}) {
  const colors = {
    negative: "bg-negative-soft text-negative",
    positive: "bg-positive-soft text-positive",
    warning: "bg-warning-soft text-warning",
  };
  return (
    <Link
      className={`cartoon-card block p-4 sm:p-5 ${prominent ? "border-brand-strong/40" : ""}`}
      href={href}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted text-xs font-bold">{label}</p>
        <span className={`${colors[tone]} grid size-9 place-items-center rounded-xl`}>
          <Icon className="size-4" name={icon} />
        </span>
      </div>
      <p
        data-financial-value
        className={`${tone === "negative" ? "text-negative" : tone === "positive" ? "text-positive" : "text-foreground"} mt-4 text-2xl font-black tracking-[-0.035em] tabular-nums`}
      >
        {value}
      </p>
      <p className="text-muted mt-2 text-xs">{helper}</p>
    </Link>
  );
}

function QuickAction({
  color,
  href,
  icon,
  label,
}: {
  color: "brand" | "negative" | "violet" | "warning";
  href: Route;
  icon: IconName;
  label: string;
}) {
  const colors = {
    brand: "bg-brand-soft text-brand-strong",
    negative: "bg-negative-soft text-negative",
    violet: "bg-violet-soft text-violet",
    warning: "bg-warning-soft text-warning",
  };
  return (
    <Link
      className="quick-action hover:border-line flex min-h-12 items-center gap-3 rounded-xl border border-transparent px-2 font-bold hover:bg-[#f1f3ef]"
      href={href}
    >
      <span className={`${colors[color]} grid size-9 place-items-center rounded-xl`}>
        <Icon className="size-4" name={icon} />
      </span>
      <span>{label}</span>
      <Icon className="text-muted ml-auto size-4" name="chevron-right" />
    </Link>
  );
}
