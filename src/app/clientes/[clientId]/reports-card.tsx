import type { Route } from "next";
import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { formatDatePtBr } from "@/features/mvp/format";
import { periodTitle, type ReportPeriodKind } from "@/features/reports/periods";
import { reportStatusInfo, toReportStatus } from "@/features/reports/status";
import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";

type Context = Awaited<ReturnType<typeof requireWorkspaceContext>>;

/**
 * Seção "Relatórios" da ficha: os três últimos relatórios e o caminho para o painel de
 * resultados. Busca os próprios dados para a ficha não esperar por ela nem quebrar sem ela.
 */
export async function ClientReportsCard({
  clientId,
  context,
}: {
  clientId: string;
  context: Context;
}) {
  const [{ data: reports, error }, { data: settings }] = await Promise.all([
    context.supabase
      .from("client_reports")
      .select("id, period_kind, period_start, period_end, status, sent_on")
      .eq("workspace_id", context.workspaceId)
      .eq("client_id", clientId)
      .order("period_start", { ascending: false })
      .limit(3),
    context.supabase
      .from("client_report_settings")
      .select("report_key, reminder_frequency")
      .eq("workspace_id", context.workspaceId)
      .eq("client_id", clientId)
      .maybeSingle(),
  ]);

  return (
    <section className="panel-card mt-4" id="relatorios">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="section-heading">
          <span className="section-heading__icon bg-brand-soft text-brand-strong">
            <Icon name="dashboard" />
          </span>
          <div>
            <h2>Relatórios</h2>
            <p>
              {settings
                ? settings.reminder_frequency === "off"
                  ? "Lembrete de envio desligado."
                  : `Lembrete ${settings.reminder_frequency === "weekly" ? "semanal" : "mensal"} ligado.`
                : "Evolução dos resultados e relatórios mensais do cliente."}
            </p>
          </div>
        </div>
        <Link
          className="button button--secondary button--small"
          href={`/clientes/${clientId}/relatorios` as Route}
        >
          <Icon className="size-4" name="dashboard" /> Ver resultados
        </Link>
      </div>
      {error ? null : reports?.length ? (
        <ul className="report-documents mt-3">
          {reports.map((report) => {
            const info = reportStatusInfo[toReportStatus(report.status)];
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
                  <span className={info.className}>{info.label}</span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted mt-3 text-sm">
          {settings
            ? "Nenhum relatório ainda."
            : "Configure o código do cliente para importar os números e ligar o lembrete."}
        </p>
      )}
    </section>
  );
}
