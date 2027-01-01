import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { AccountShell } from "@/app/_components/account-shell";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { StatusToast } from "@/components/ui/toaster";
import { preloadAttentionItems } from "@/features/alerts/attention";
import { formatDateTimePtBr, isoDateInTimeZone } from "@/features/mvp/format";
import { neighborMonths } from "@/features/reports/month-availability";
import { periodFor, periodLabel, type ReportPeriodKind } from "@/features/reports/periods";
import { loadReportPage } from "@/features/reports/report-page-data";
import { toReportStatus } from "@/features/reports/status";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { MetricCards } from "../_components/metric-cards";
import { ReportStatusChip } from "../_components/report-status-chip";
import { ResultSources } from "../_components/result-sources";
import { SuggestionList } from "../_components/suggestion-list";
import { deleteReport, downloadReportDocument } from "../actions";
import { ReportContentForm } from "./report-content-form";
import { ReportDocumentForm } from "./report-document-form";
import { ReportStatusControls } from "./report-status-controls";

export const metadata: Metadata = { title: "Relatório" };

const statusMessages: Record<string, { message: string; tone: "error" | "success" | "warning" }> = {
  created: { message: "Rascunho criado. Preencha os textos e revise os números.", tone: "success" },
  "delete-error": { message: "Não foi possível excluir o relatório.", tone: "error" },
  "delete-sent": {
    message: "Relatório enviado não é excluído. Volte para revisado antes.",
    tone: "warning",
  },
  "document-attached": { message: "PDF anexado ao relatório.", tone: "success" },
  "document-missing": { message: "O PDF não foi encontrado. Anexe de novo.", tone: "error" },
  "document-version": {
    message: "Nova versão do PDF anexada. A anterior continua guardada.",
    tone: "success",
  },
  draft: { message: "O relatório voltou para rascunho.", tone: "success" },
  imported: { message: "Arquivo importado. Números e textos atualizados.", tone: "success" },
  "imported-locked": {
    message: "Números importados. O texto não mudou porque o relatório já foi enviado.",
    tone: "warning",
  },
  reviewed: { message: "Relatório marcado como revisado.", tone: "success" },
  saved: { message: "Textos do relatório salvos.", tone: "success" },
  sent: {
    message: "Relatório marcado como enviado. O lembrete do período saiu da Central de atenção.",
    tone: "success",
  },
  "sent-future": { message: "A data de envio não pode ser depois de hoje.", tone: "error" },
  "sent-invalid": { message: "Informe a data do envio para marcar como enviado.", tone: "error" },
  "status-error": { message: "Não foi possível mudar a situação do relatório.", tone: "error" },
};

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ reportId: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const [{ reportId: raw }, query, context] = await Promise.all([
    params,
    searchParams,
    requireWorkspaceContext(),
  ]);
  preloadAttentionItems(context);
  const reportId = z.string().uuid().safeParse(raw);
  if (!reportId.success) notFound();
  const data = await loadReportPage(context, reportId.data);
  if (!data) notFound();
  const { report, view } = data;
  const client = data.clientContext.client!;
  const status = toReportStatus(report.status);
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const { data: documents } = await context.supabase
    .from("client_report_documents")
    .select("id, version, size_bytes, created_at")
    .eq("workspace_id", context.workspaceId)
    .eq("report_id", report.id)
    .order("version", { ascending: false });
  const feedback = query.status ? statusMessages[query.status] : undefined;
  const label = periodLabel(data.period);
  // Vizinhos entre os relatórios do mesmo cliente e do mesmo tipo de período.
  const siblings = data.clientContext.reports.filter(
    (row) => row.period_kind === report.period_kind,
  );
  const neighbors = neighborMonths(
    siblings.map((row) => row.period_start),
    report.period_start,
  );
  const siblingHref = (start: string | null) => {
    const sibling = start ? siblings.find((row) => row.period_start === start) : undefined;
    return sibling ? (`/relatorios/${sibling.id}` as Route) : null;
  };
  const siblingLabel = (start: string) =>
    periodLabel(periodFor(report.period_kind as ReportPeriodKind, start));
  const previousHref = siblingHref(neighbors.previous);
  const nextHref = siblingHref(neighbors.next);
  const hasTexts = Boolean(
    report.highlight?.trim() || data.actions.length || data.nextSteps.length,
  );
  const steps = [
    { done: Boolean(view.current), label: "Números importados", missing: "números do período" },
    { done: hasTexts, label: "Textos escritos", missing: "textos do relatório" },
    { done: Boolean(documents?.length), label: "PDF anexado", missing: "PDF anexado" },
    { done: status === "sent", label: "Enviado ao cliente", missing: "envio ao cliente" },
  ];

  return (
    <AccountShell
      actions={
        <Link
          className="button button--secondary"
          href={`/relatorios/${report.id}/imprimir` as Route}
        >
          <Icon className="size-4" name="file" /> Versão para PDF
        </Link>
      }
      description={client.name}
      title={`Relatório de ${label}`}
    >
      {feedback ? <StatusToast message={feedback.message} tone={feedback.tone} /> : null}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Caminho" className="flex flex-wrap items-center gap-2 text-sm">
          <Link className="client-detail-link" href="/relatorios">
            Relatórios
          </Link>
          <Icon className="size-3.5" name="chevron-right" />
          <Link className="client-detail-link" href={`/clientes/${client.id}/relatorios` as Route}>
            Resultados de {client.name}
          </Link>
        </nav>
        <nav aria-label="Outros relatórios do cliente" className="month-stepper">
          {previousHref && neighbors.previous ? (
            <Link
              aria-label={`Relatório de ${siblingLabel(neighbors.previous)}`}
              href={previousHref}
            >
              <Icon className="size-4 rotate-90" name="arrow-down" />
            </Link>
          ) : (
            <span aria-hidden="true">
              <Icon className="size-4 rotate-90" name="arrow-down" />
            </span>
          )}
          {nextHref && neighbors.next ? (
            <Link aria-label={`Relatório de ${siblingLabel(neighbors.next)}`} href={nextHref}>
              <Icon className="size-4 -rotate-90" name="arrow-down" />
            </Link>
          ) : (
            <span aria-hidden="true">
              <Icon className="size-4 -rotate-90" name="arrow-down" />
            </span>
          )}
        </nav>
      </div>

      <section className="panel-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="section-heading">
            <span className="section-heading__icon bg-violet-soft text-violet">
              <Icon name="file" />
            </span>
            <div>
              <h2>Situação</h2>
              <p>Rascunho, revisado e enviado. O lembrete do período só some quando enviado.</p>
            </div>
          </div>
          <ReportStatusChip status={status} />
        </div>
        <ol aria-label="Etapas do relatório" className="report-progress">
          {steps.map((step) => (
            <li data-done={step.done} key={step.label}>
              <span aria-hidden="true" className="report-progress__mark">
                {step.done ? <Icon className="size-3" name="check" /> : null}
              </span>
              {step.label}
              <span className="sr-only">{step.done ? ": feito" : ": pendente"}</span>
            </li>
          ))}
        </ol>
        <div className="mt-4">
          <ReportStatusControls
            missing={steps.slice(0, -1).flatMap((step) => (step.done ? [] : [step.missing]))}
            reportId={report.id}
            sentOn={report.sent_on}
            status={status}
            today={today}
          />
        </div>
      </section>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="report-numbers" className="panel-card">
          <div className="section-heading mb-4">
            <span className="section-heading__icon bg-brand-soft text-brand-strong">
              <Icon name="dashboard" />
            </span>
            <div>
              <h2 id="report-numbers">Números do período</h2>
              <p>Vêm da importação. Investimento é o gasto real na plataforma de anúncios.</p>
            </div>
          </div>
          {view.current ? (
            <MetricCards
              comparisons={view.comparisons}
              current={view.current}
              template={data.template}
            />
          ) : (
            <p className="helper-note" role="status">
              <Icon className="size-4" name="info" />
              Ainda não há números deste período. Importe o arquivo do relatório em{" "}
              <Link className="client-detail-link" href="/relatorios?importar=1#importar-relatorio">
                Relatórios
              </Link>
              .
            </p>
          )}
          <h3 className="mt-5 mb-3 font-black">Onde estão os resultados</h3>
          <ResultSources breakdowns={view.breakdowns} heading="h4" template={data.template} />
        </section>
        <aside aria-labelledby="report-suggestions" className="panel-card">
          <h2 className="font-black" id="report-suggestions">
            Sugestões para o texto
          </h2>
          <p className="text-muted mt-1 text-xs">
            Regras sobre os números do cliente. Use o que fizer sentido.
          </p>
          <SuggestionList suggestions={view.suggestions} />
        </aside>
      </div>

      <section aria-labelledby="report-texts" className="panel-card mt-4">
        <div className="section-heading mb-4">
          <span className="section-heading__icon bg-violet-soft text-violet">
            <Icon name="edit" />
          </span>
          <div>
            <h2 id="report-texts">Textos do relatório</h2>
            <p>O que o cliente lê: destaque, o que fizemos e próximos passos.</p>
          </div>
        </div>
        <ReportContentForm
          actions={data.actions}
          highlight={report.highlight}
          nextSteps={data.nextSteps}
          readOnly={status === "sent"}
          reportId={report.id}
          template={data.template}
        />
      </section>

      <section aria-labelledby="report-pdf" className="panel-card mt-4">
        <div className="section-heading mb-4">
          <span className="section-heading__icon bg-brand-soft text-brand-strong">
            <Icon name="paperclip" />
          </span>
          <div>
            <h2 id="report-pdf">PDF enviado ao cliente</h2>
            <p>
              Gere em “Versão para PDF” (Salvar como PDF) e anexe aqui. Cada envio vira uma versão.
            </p>
          </div>
        </div>
        {documents?.length ? (
          <ul className="report-documents">
            {documents.map((document, index) => (
              <li key={document.id}>
                <span>
                  <strong>Versão {document.version}</strong>
                  {index === 0 ? <span className="entity-chip ml-2">Vigente</span> : null}
                  <span className="text-muted block text-xs">
                    {formatDateTimePtBr(document.created_at, context.workspaceTimezone)} ·{" "}
                    {Math.max(1, Math.round(document.size_bytes / 1024))} KB
                  </span>
                </span>
                <form action={downloadReportDocument}>
                  <input name="reportId" type="hidden" value={report.id} />
                  <input name="documentId" type="hidden" value={document.id} />
                  <button
                    aria-label={`Baixar a versão ${document.version}`}
                    className="button button--secondary button--small"
                    type="submit"
                  >
                    <Icon className="size-4" name="download" /> Baixar
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4">
          <ReportDocumentForm hasDocument={Boolean(documents?.length)} reportId={report.id} />
        </div>
      </section>

      {status !== "sent" ? (
        <section className="mt-4 flex justify-end">
          <form action={deleteReport}>
            <input name="reportId" type="hidden" value={report.id} />
            <ConfirmDialog
              className="button button--secondary button--small text-negative"
              confirmLabel="Excluir relatório"
              confirmation="O rascunho, os textos e os PDFs anexados saem de vez. Os números do período continuam no painel do cliente."
              icon="trash"
              label="Excluir relatório"
              title={`Excluir o relatório de ${label}`}
              triggerIcon="trash"
            />
          </form>
        </section>
      ) : null}
    </AccountShell>
  );
}
