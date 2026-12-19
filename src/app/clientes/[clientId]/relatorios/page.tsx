import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { AccountShell } from "@/app/_components/account-shell";
import { SubmitButton } from "@/app/_components/submit-button";
import { ActionsTimeline } from "@/app/relatorios/_components/actions-timeline";
import { EvolutionChart } from "@/app/relatorios/_components/evolution-chart";
import { MetricCards } from "@/app/relatorios/_components/metric-cards";
import { ResultSources } from "@/app/relatorios/_components/result-sources";
import { SuggestionList } from "@/app/relatorios/_components/suggestion-list";
import { FormPanel } from "@/components/ui/form-panel";
import { ReportDeadline } from "@/app/relatorios/_components/report-deadline";
import { ReportStatusChip } from "@/app/relatorios/_components/report-status-chip";
import { Icon } from "@/components/ui/icon";
import { StatusToast } from "@/components/ui/toaster";
import { preloadAttentionItems } from "@/features/alerts/attention";
import { formatDatePtBr, isoDateInTimeZone } from "@/features/mvp/format";
import { suggestReportKey } from "@/features/reports/forms";
import { loadClientReportContext } from "@/features/reports/load";
import { neighborMonths } from "@/features/reports/month-availability";
import {
  monthName,
  periodFor,
  periodLabel,
  periodTitle,
  previousPeriodNoun,
  type ReportPeriodKind,
} from "@/features/reports/periods";
import {
  allServicesPaused,
  describeReminder,
  dueReportReminders,
  type ReminderAnchor,
  type ReminderFrequency,
} from "@/features/reports/reminder";
import { readActions, type ReportTemplate } from "@/features/reports/schema";
import { toReportStatus } from "@/features/reports/status";
import { buildReportView } from "@/features/reports/view";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { openReportForPeriod } from "@/app/relatorios/actions";

import { MetricsNoteForm } from "./metrics-note-form";
import { ReportSettingsForm } from "./report-settings-form";

export const metadata: Metadata = { title: "Resultados do cliente" };

const statusMessages: Record<string, { message: string; tone: "success" }> = {
  imported: { message: "Arquivo importado. O painel já mostra os números novos.", tone: "success" },
  "settings-saved": { message: "Configuração de relatórios salva.", tone: "success" },
};

function positive(value: number | string | null | undefined) {
  const number = Number(value);
  return value !== null && value !== undefined && Number.isFinite(number) && number > 0
    ? number
    : null;
}

export default async function ClientResultsPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{ mes?: string; status?: string }>;
}) {
  const [{ clientId: raw }, query, context] = await Promise.all([
    params,
    searchParams,
    requireWorkspaceContext(),
  ]);
  preloadAttentionItems(context);
  const clientId = z.string().uuid().safeParse(raw);
  if (!clientId.success) notFound();
  const data = await loadClientReportContext(context, clientId.data);
  if (!data.client) notFound();
  const { client, settings } = data;
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const template: ReportTemplate =
    settings?.template === "ecommerce" ? "ecommerce" : "local_service";
  const targets = {
    costPerResult: positive(settings?.target_cost_per_result),
    roas: positive(settings?.target_roas),
  };
  // Cliente por ciclo de cobrança acompanha ciclos; sem números de ciclo ainda, ficam os meses.
  const hasCycles = data.metrics.some((row) => row.period_kind === "cycle");
  const hasMonths = data.metrics.some((row) => row.period_kind === "month");
  const primaryKind: "cycle" | "month" =
    hasCycles && (settings?.cycle_start_day || !hasMonths) ? "cycle" : "month";
  const periodOf = (start: string) => periodFor(primaryKind, start);
  const months = data.metrics.filter((row) => row.period_kind === primaryKind);
  // `?mes=` escolhe o mês do painel; sem ele (ou com um mês sem números) fica o mais recente.
  const latest = months.find((row) => row.period_start === query.mes) ?? months.at(-1) ?? null;
  const neighbors = latest
    ? neighborMonths(
        months.map((row) => row.period_start),
        latest.period_start,
      )
    : { next: null, previous: null };
  const latestReport = latest
    ? data.reports.find(
        (report) =>
          report.period_kind === primaryKind && report.period_start === latest.period_start,
      )
    : undefined;
  const monthHref = (start: string) =>
    `/clientes/${client.id}/relatorios?mes=${start}#latest-month` as Route;
  const view = latest
    ? buildReportView({
        managementStart: data.managementStart,
        metrics: data.metrics,
        period: periodOf(latest.period_start),
        targets,
        template,
      })
    : null;
  const hasRecurringBilling = Boolean(data.billing.billingDay || data.billing.dueDates.length);
  const reminderSettings = {
    activeFrom: settings?.reminder_active_from ?? null,
    anchor: (settings?.reminder_anchor ?? "billing") as ReminderAnchor,
    cycleStartDay: settings?.cycle_start_day ?? null,
    dayOfMonth: settings?.reminder_day_of_month ?? null,
    frequency: (settings?.reminder_frequency ?? "off") as ReminderFrequency,
    leadDays: settings?.reminder_lead_days ?? 1,
    weekday: settings?.reminder_weekday ?? null,
  };
  const reminderKind =
    reminderSettings.frequency === "weekly"
      ? "week"
      : reminderSettings.cycleStartDay
        ? "cycle"
        : "month";
  const sentStarts = new Set(
    data.reports
      .filter((report) => report.status === "sent" && report.period_kind === reminderKind)
      .map((report) => report.period_start),
  );
  const due = dueReportReminders(reminderSettings, data.billing, today, sentStarts);
  const archivedOrInactive =
    Boolean(client.archived_at) ||
    client.commercial_status !== "active" ||
    allServicesPaused(data.services);
  const feedback = query.status ? statusMessages[query.status] : undefined;

  const timelineCard = (
    <section aria-labelledby="timeline" className="panel-card">
      <h2 className="mb-3 font-black" id="timeline">
        Ações e resultados
      </h2>
      <ActionsTimeline
        entries={data.reports.map((report) => ({
          actions: readActions(report.actions),
          end: report.period_end,
          kind: report.period_kind as ReportPeriodKind,
          start: report.period_start,
        }))}
      />
    </section>
  );
  const reportsCard = (
    <section aria-labelledby="client-reports" className="panel-card">
      <h2 className="mb-3 font-black" id="client-reports">
        Relatórios
      </h2>
      {data.reports.length ? (
        <ul className="report-documents">
          {data.reports.map((report) => {
            return (
              <li key={report.id}>
                <Link className="client-detail-link" href={`/relatorios/${report.id}` as Route}>
                  {periodTitle({
                    end: report.period_end,
                    kind: report.period_kind as ReportPeriodKind,
                    start: report.period_start,
                  })}
                </Link>
                <span className="flex items-center gap-2">
                  {report.sent_on ? (
                    <span className="text-muted text-xs">{formatDatePtBr(report.sent_on)}</span>
                  ) : null}
                  <ReportStatusChip status={toReportStatus(report.status)} />
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted text-sm">Nenhum relatório deste cliente ainda.</p>
      )}
    </section>
  );
  const settingsPanel = (
    <FormPanel
      className={settings ? "mt-4" : "mb-4"}
      defaultOpen={!settings}
      description={
        settings
          ? `Código ${settings.report_key} · ${describeReminder(reminderSettings, data.billing)}`
          : "Defina o código de importação e ligue o lembrete de envio"
      }
      icon="settings"
      id="configuracao-relatorios"
      title="Configuração de relatórios"
      tone="violet"
    >
      {archivedOrInactive ? (
        <p className="helper-note mb-4" role="status">
          <Icon className="size-4" name="info" />
          Cliente fora do status ativo, arquivado ou com os serviços pausados não gera lembrete de
          envio.
        </p>
      ) : null}
      <ReportSettingsForm
        clientId={client.id}
        defaultStart={settings?.management_started_on ? null : data.managementStart}
        hasRecurringBilling={hasRecurringBilling}
        reminderSummary={describeReminder(reminderSettings, data.billing)}
        values={{
          anchor: reminderSettings.anchor,
          cycleStartDay: reminderSettings.cycleStartDay,
          dayOfMonth: reminderSettings.dayOfMonth,
          frequency: reminderSettings.frequency,
          leadDays: reminderSettings.leadDays,
          managementStartedOn: settings?.management_started_on ?? null,
          reportKey: settings?.report_key ?? suggestReportKey(client.name),
          targetCostPerResult: settings?.target_cost_per_result ?? null,
          targetRoas: settings?.target_roas ?? null,
          template,
          weekday: reminderSettings.weekday,
        }}
      />
    </FormPanel>
  );

  return (
    <AccountShell
      actions={
        <Link className="button button--secondary" href="/relatorios?importar=1#importar-relatorio">
          <Icon className="size-4" name="upload" /> Importar arquivo
        </Link>
      }
      description="Evolução desde o início da gestão, relatórios enviados e o lembrete de envio."
      title={`Resultados de ${client.name}`}
    >
      {feedback ? <StatusToast message={feedback.message} tone={feedback.tone} /> : null}
      <nav aria-label="Caminho" className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Link className="client-detail-link" href={`/clientes/${client.id}` as Route}>
          {client.name}
        </Link>
        <Icon className="size-3.5" name="chevron-right" />
        <span>Resultados e relatórios</span>
      </nav>

      {data.unavailable ? (
        <p className="helper-note mb-4" role="status">
          <Icon className="size-4" name="info" />
          Não foi possível carregar os relatórios agora. Recarregue a página em instantes.
        </p>
      ) : null}

      {/* Sem configuração, ela é o primeiro passo; depois vira consulta rara e vai para o fim. */}
      {settings ? null : settingsPanel}

      {due.length && !archivedOrInactive ? (
        <section aria-labelledby="client-pending" className="panel-card mb-4">
          <h2 className="mb-2 flex items-center gap-2 font-black" id="client-pending">
            <Icon className="text-warning size-5" name="bell" /> A enviar
          </h2>
          <ul className="report-pending">
            {due.map((reminder) => {
              const existing = data.reports.find(
                (report) =>
                  report.period_kind === reminder.period.kind &&
                  report.period_start === reminder.period.start,
              );
              return (
                <li key={reminder.period.start}>
                  <Link
                    className="report-pending__link"
                    href={
                      (existing
                        ? `/relatorios/${existing.id}`
                        : `/relatorios?cliente=${client.id}&periodo=${reminder.period.kind}.${reminder.period.start}#novo-relatorio`) as Route
                    }
                  >
                    <span>
                      <strong>Relatório de {periodLabel(reminder.period)}</strong>
                      <span className="text-muted block text-xs">
                        {existing ? "Rascunho iniciado" : "Ainda não criado"} · enviar até{" "}
                        {formatDatePtBr(reminder.sendOn)}
                        {reminder.usedFallback ? " · dia fixo (sem cobrança recorrente)" : ""}
                      </span>
                    </span>
                    <ReportDeadline date={reminder.sendOn} today={today} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {view && latest ? (
        <>
          <section aria-labelledby="latest-month" className="panel-card">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="section-heading">
                <span className="section-heading__icon bg-brand-soft text-brand-strong">
                  <Icon name="dashboard" />
                </span>
                <div>
                  <h2 id="latest-month">{periodTitle(periodOf(latest.period_start))}</h2>
                  <p>Comparado com o {previousPeriodNoun(primaryKind)} e com antes da gestão.</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <nav
                  aria-label={primaryKind === "cycle" ? "Ciclos com números" : "Meses com números"}
                  className="month-stepper"
                >
                  {neighbors.previous ? (
                    <Link
                      aria-label={`Ver ${periodLabel(periodOf(neighbors.previous))}`}
                      href={monthHref(neighbors.previous)}
                    >
                      <Icon className="size-4 rotate-90" name="arrow-down" />
                    </Link>
                  ) : (
                    <span aria-hidden="true">
                      <Icon className="size-4 rotate-90" name="arrow-down" />
                    </span>
                  )}
                  {neighbors.next ? (
                    <Link
                      aria-label={`Ver ${periodLabel(periodOf(neighbors.next))}`}
                      href={monthHref(neighbors.next)}
                    >
                      <Icon className="size-4 -rotate-90" name="arrow-down" />
                    </Link>
                  ) : (
                    <span aria-hidden="true">
                      <Icon className="size-4 -rotate-90" name="arrow-down" />
                    </span>
                  )}
                </nav>
                {latestReport ? (
                  <Link
                    className="button button--secondary button--small"
                    href={`/relatorios/${latestReport.id}` as Route}
                  >
                    <Icon className="size-4" name="file" /> Abrir relatório
                  </Link>
                ) : (
                  <form action={openReportForPeriod}>
                    <input name="clientId" type="hidden" value={client.id} />
                    <input
                      name="period"
                      type="hidden"
                      value={`${primaryKind}.${latest.period_start}`}
                    />
                    <SubmitButton
                      className="button--small"
                      idleLabel={
                        primaryKind === "cycle"
                          ? "Criar relatório do ciclo"
                          : `Criar relatório de ${monthName(latest.period_start)}`
                      }
                      pendingLabel="Criando…"
                    />
                  </form>
                )}
              </div>
            </div>
            <MetricCards
              comparisons={view.comparisons}
              current={view.current}
              template={template}
            />
          </section>
        </>
      ) : (
        <section className="panel-card">
          <p className="text-muted text-sm">
            Ainda não há números deste cliente. Defina o código acima e importe o arquivo do
            relatório em{" "}
            <Link className="client-detail-link" href="/relatorios?importar=1#importar-relatorio">
              Relatórios
            </Link>
            .
          </p>
        </section>
      )}

      {latest && view ? (
        // Duas colunas contínuas: em linhas, cartões de alturas diferentes deixavam buracos.
        <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="grid min-w-0 gap-4">
            <section aria-labelledby="evolution" className="panel-card">
              <h2 className="font-black" id="evolution">
                Evolução desde o início da gestão
              </h2>
              <p className="text-muted mb-4 text-sm">
                {data.managementStart
                  ? `Gestão desde ${formatDatePtBr(data.managementStart)}.`
                  : "Defina o início da gestão na configuração."}
              </p>
              <EvolutionChart
                baseline={view.baseline}
                headingId="evolution"
                kind={view.evolutionKind}
                series={view.evolution}
                template={template}
              />
            </section>
            <section aria-labelledby="sources" className="panel-card">
              <h2 className="mb-3 font-black" id="sources">
                Onde estão os resultados
              </h2>
              <ResultSources breakdowns={view.breakdowns} template={template} />
            </section>
            {timelineCard}
          </div>
          <div className="grid min-w-0 gap-4">
            <aside aria-labelledby="client-suggestions" className="panel-card">
              <h2 className="font-black" id="client-suggestions">
                O que chama atenção
              </h2>
              <SuggestionList suggestions={view.suggestions} />
            </aside>
            <section aria-labelledby="month-note" className="panel-card">
              <h2 className="font-black" id="month-note">
                Anotação interna
              </h2>
              <p className="text-muted mb-3 text-sm">Não aparece no relatório nem no PDF.</p>
              <MetricsNoteForm
                label={`O que mudou no negócio em ${periodLabel(periodOf(latest.period_start))}`}
                metricsId={latest.id}
                note={latest.internal_note}
              />
            </section>
            {reportsCard}
          </div>
        </div>
      ) : (
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
          {timelineCard}
          {reportsCard}
        </div>
      )}
      {settings ? settingsPanel : null}
    </AccountShell>
  );
}
