import type { Metadata, Route } from "next";
import Link from "next/link";

import { AccountShell } from "@/app/_components/account-shell";
import { FormPanel } from "@/components/ui/form-panel";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { SleepyMascot } from "@/components/ui/mascot";
import { RecordCell, RecordList, RecordRow } from "@/components/ui/record-row";
import { SearchClearField } from "@/components/ui/search-clear-field";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusToast } from "@/components/ui/toaster";
import { getAttentionItems } from "@/features/alerts/attention";
import { formatDatePtBr, isoDateInTimeZone } from "@/features/mvp/format";
import { parsePeriodToken } from "@/features/reports/forms";
import { monthsByClient } from "@/features/reports/month-availability";
import {
  monthStartOf,
  periodFor,
  periodLabel,
  periodTitle,
  type ReportPeriodKind,
} from "@/features/reports/periods";
import { reportStatusInfo, reportStatuses, toReportStatus } from "@/features/reports/status";
import { foldSearchText } from "@/features/search/list-query";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { ImportPanel } from "./import-panel";
import { NewReportForm } from "./new-report-form";

import { ReportDeadline } from "./_components/report-deadline";
import { ReportStatusChip } from "./_components/report-status-chip";
import { deleteReport } from "./actions";

export const metadata: Metadata = { title: "Relatórios" };

const columns = "minmax(0, 1fr) 11rem 7.5rem 7rem 0 6.5rem 1rem";
const columnLabels = ["Cliente", "Período", "Envio", "Situação", "", "", ""];

const statusMessages: Record<string, { message: string; tone: "error" | "success" | "warning" }> = {
  "create-error": { message: "Não foi possível criar o relatório.", tone: "error" },
  deleted: { message: "Relatório excluído.", tone: "success" },
  invalid: { message: "Escolha o cliente e o mês do relatório.", tone: "error" },
  "no-data": {
    message:
      "Esse mês ainda não tem números importados. Importe o arquivo antes de criar o relatório.",
    tone: "warning",
  },
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    cliente?: string;
    importar?: string;
    novo?: string;
    periodo?: string;
    q?: string;
    situacao?: string;
    status?: string;
  }>;
}) {
  const [query, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const statusFilter = reportStatuses.find((status) => status === query.situacao) ?? null;
  const search = foldSearchText(query.q ?? "").trim();

  const [attention, { data: reportRows, error }, { data: clientRows }, { data: metricRows }] =
    await Promise.all([
      getAttentionItems(context),
      // Tudo em páginas: o filtro por situação e a busca rodam aqui, e um corte escondia relatórios.
      fetchAllRows((from, to) =>
        context.supabase
          .from("client_reports")
          .select(
            "id, client_id, period_kind, period_start, period_end, status, sent_on, clients(name)",
          )
          .eq("workspace_id", context.workspaceId)
          .order("period_start", { ascending: false })
          .order("id")
          .range(from, to),
      ),
      fetchAllRows((from, to) =>
        context.supabase
          .from("clients")
          .select("id, name, trade_name, commercial_status")
          .eq("workspace_id", context.workspaceId)
          .is("archived_at", null)
          .order("name")
          .order("id")
          .range(from, to),
      ),
      // Só os meses com números: é o que decide quais meses o seletor oferece.
      fetchAllRows((from, to) =>
        context.supabase
          .from("client_report_metrics")
          .select("client_id, period_kind, period_start")
          .eq("workspace_id", context.workspaceId)
          .in("period_kind", ["month", "cycle"])
          .order("id")
          .range(from, to),
      ),
    ]);

  const pending = attention.items.filter((item) => item.source === "report");
  const reports = (reportRows ?? []).filter(
    (report) =>
      (!statusFilter || report.status === statusFilter) &&
      (!search || foldSearchText(report.clients?.name ?? "").includes(search)),
  );
  const counts = Object.fromEntries(
    reportStatuses.map((status) => [
      status,
      (reportRows ?? []).filter((report) => report.status === status).length,
    ]),
  );

  const requested = parsePeriodToken(query.periodo);
  const months = monthsByClient(metricRows ?? [], reportRows ?? []);
  const showImport = query.importar === "1";
  const showCreator = !showImport && Boolean(query.novo || query.cliente || requested);
  const feedback = query.status ? statusMessages[query.status] : undefined;
  const filterHref = (status: string | null) => {
    const parameters = new URLSearchParams();
    if (status) parameters.set("situacao", status);
    if (query.q) parameters.set("q", query.q);
    const text = parameters.toString();
    return (text ? `/relatorios?${text}` : "/relatorios") as Route;
  };

  return (
    <AccountShell
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            className="button button--secondary"
            href={"/relatorios?importar=1#importar-relatorio" as Route}
          >
            <Icon className="size-4" name="upload" /> Importar
          </Link>
          <Link
            className="button button--primary"
            href={"/relatorios?novo=1#novo-relatorio" as Route}
          >
            <Icon className="size-4" name="plus" /> Relatório do mês
          </Link>
        </div>
      }
      description="Relatórios mensais dos clientes: números, textos, PDF e o lembrete de envio."
      title="Relatórios"
    >
      {feedback ? <StatusToast message={feedback.message} tone={feedback.tone} /> : null}

      <section aria-labelledby="pending-reports" className="panel-card">
        <div className="section-heading">
          <span className="section-heading__icon bg-warning-soft text-warning">
            <Icon name="bell" />
          </span>
          <div>
            <h2 id="pending-reports">A enviar</h2>
            <p>Calculado pela configuração de cada cliente. Some quando o relatório é enviado.</p>
          </div>
        </div>
        {pending.length ? (
          <ul className="report-pending mt-4">
            {pending.map((item) => {
              return (
                <li key={item.id}>
                  <Link className="report-pending__link" href={item.href}>
                    <span>
                      <strong>{item.subject}</strong>
                      <span className="text-muted block text-xs">{item.meta}</span>
                    </span>
                    <ReportDeadline date={item.date} today={today} />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-2 flex items-center gap-3">
            <SleepyMascot />
            <p className="text-muted text-sm">
              Nenhum relatório a enviar agora. Ligue o lembrete na página de resultados de cada
              cliente.
            </p>
          </div>
        )}
      </section>

      {/* Cada formulário só aparece quando pedido, pelo topo ou por um atalho de outra tela. */}
      {showCreator ? (
        <FormPanel
          className="mt-4"
          defaultOpen
          description="Escolha o cliente e o mês: abre o relatório ou cria o rascunho"
          icon="calendar"
          id="novo-relatorio"
          title="Relatório do mês"
        >
          <NewReportForm
            clients={(clientRows ?? []).map((client) => ({
              id: client.id,
              name: client.name,
              status: client.commercial_status,
              tradeName: client.trade_name,
            }))}
            defaultClientId={query.cliente}
            months={months}
            requestedMonth={
              requested && requested.kind !== "week" ? monthStartOf(requested.start) : null
            }
            requestedLabel={
              requested && requested.kind !== "week"
                ? periodLabel(periodFor(requested.kind, requested.start))
                : null
            }
          />
        </FormPanel>
      ) : null}
      {showImport ? (
        <FormPanel
          className="mt-4"
          defaultOpen
          description="Números de vários meses e os textos, com prévia antes de gravar"
          icon="upload"
          id="importar-relatorio"
          title="Importar arquivo do relatório"
          tone="violet"
        >
          <ImportPanel />
        </FormPanel>
      ) : null}

      <section aria-labelledby="report-list" className="mt-4">
        <form
          className="panel-card mb-4 grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3!"
          method="get"
        >
          <h2 className="text-lg font-black col-span-2" id="report-list">
            Todos os relatórios
          </h2>
          {statusFilter ? <input name="situacao" type="hidden" value={statusFilter} /> : null}
          <label className="relative">
            <span className="sr-only">Buscar relatórios por cliente</span>
            <Icon
              className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              name="search"
            />
            <SearchClearField
              aria-label="Buscar relatórios por cliente"
              className="min-h-11 w-full rounded-xl pr-4 pl-9 text-sm"
              defaultValue={query.q ?? ""}
              placeholder="Nome do cliente"
            />
          </label>
          <button className="button button--primary" type="submit">
            Filtrar
          </button>
          <div className="client-filter-pills col-span-2">
            <a aria-current={statusFilter ? undefined : "page"} href={filterHref(null)}>
              Todos ({reportRows?.length ?? 0})
            </a>
            {reportStatuses.map((status) => (
              <a
                aria-current={statusFilter === status ? "page" : undefined}
                href={filterHref(status)}
                key={status}
              >
                {reportStatusInfo[status].plural} ({counts[status]})
              </a>
            ))}
          </div>
        </form>

        {error ? (
          <p className="helper-note" role="status">
            <Icon className="size-4" name="info" />
            Não foi possível carregar os relatórios agora. Recarregue a página em instantes.
          </p>
        ) : reports.length ? (
          <RecordList columns={columns} head={columnLabels}>
            {reports.map((report) => {
              const status = toReportStatus(report.status);
              const info = reportStatusInfo[status];
              const period = {
                end: report.period_end,
                kind: report.period_kind as ReportPeriodKind,
                start: report.period_start,
              };
              return (
                <RecordRow
                  cells={
                    <>
                      <RecordCell label="Período">
                        <span>{periodTitle(period)}</span>
                      </RecordCell>
                      <RecordCell label="Envio">
                        {report.sent_on ? formatDatePtBr(report.sent_on) : "—"}
                      </RecordCell>
                    </>
                  }
                  key={report.id}
                  quickAction={
                    <Link
                      aria-label={`Abrir o relatório de ${periodLabel(period)} de ${report.clients?.name ?? "cliente"}`}
                      className="button button--secondary button--small"
                      href={`/relatorios/${report.id}` as Route}
                    >
                      Abrir
                    </Link>
                  }
                  status={<ReportStatusChip status={status} />}
                  title={report.clients?.name ?? "Cliente"}
                  tone={info.tone}
                >
                  <div className="flex flex-wrap gap-2">
                    <Link
                      className="button button--secondary button--small"
                      href={`/relatorios/${report.id}/imprimir` as Route}
                    >
                      <Icon className="size-4" name="file" /> Versão para PDF
                    </Link>
                    <Link
                      className="button button--secondary button--small"
                      href={`/clientes/${report.client_id}/relatorios` as Route}
                    >
                      <Icon className="size-4" name="dashboard" /> Resultados do cliente
                    </Link>
                    {status === "sent" ? null : (
                      <form action={deleteReport}>
                        <input name="reportId" type="hidden" value={report.id} />
                        <ConfirmDialog
                          className="button button--secondary button--small text-negative"
                          confirmLabel="Excluir rascunho"
                          confirmation="O relatório e os PDFs anexados a ele são apagados. Os números importados do cliente continuam."
                          label="Excluir"
                          title={`Excluir o relatório de ${periodLabel(period)}`}
                          triggerLabel={`Excluir o relatório de ${periodLabel(period)} de ${report.clients?.name ?? "cliente"}`}
                        />
                      </form>
                    )}
                  </div>
                </RecordRow>
              );
            })}
          </RecordList>
        ) : (
          <EmptyState
            action={
              statusFilter || search ? (
                <Link className="button button--secondary button--small" href="/relatorios">
                  Limpar filtros
                </Link>
              ) : null
            }
            icon="file"
            title={
              statusFilter || search
                ? "Nenhum relatório com esses filtros"
                : "Nenhum relatório ainda"
            }
          >
            {statusFilter || search
              ? "Tente outro cliente ou outra situação."
              : "Importe o arquivo do mês e depois crie o relatório, pelos botões do topo."}
          </EmptyState>
        )}
      </section>
    </AccountShell>
  );
}
