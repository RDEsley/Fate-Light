import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { Icon } from "@/components/ui/icon";
import { PrintButton } from "@/components/ui/print-button";
import { periodLabel } from "@/features/reports/periods";
import { loadReportPage } from "@/features/reports/report-page-data";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { ReportSheet } from "../../_components/report-sheet";

export const metadata: Metadata = { robots: { index: false }, title: "Relatório para impressão" };

/**
 * Versão do relatório para "Salvar como PDF": três folhas A4 sem o menu do sistema. O PDF
 * gerado volta para o Fate Light pelo anexo do relatório.
 */
export default async function PrintReportPage({
  params,
}: {
  params: Promise<{ reportId: string }>;
}) {
  const [{ reportId: raw }, context] = await Promise.all([params, requireWorkspaceContext()]);
  const reportId = z.string().uuid().safeParse(raw);
  if (!reportId.success) notFound();
  const data = await loadReportPage(context, reportId.data);
  if (!data) notFound();
  const client = data.clientContext.client!;

  return (
    <main className="report-print">
      <div className="report-print__toolbar">
        <Link className="button button--secondary" href={`/relatorios/${data.report.id}` as Route}>
          <Icon className="size-4" name="arrow-left" /> Voltar ao relatório
        </Link>
        <p className="text-muted text-sm">
          Relatório de {periodLabel(data.period)} · {client.name}. Na janela de impressão, escolha
          “Salvar como PDF”, papel A4 e margens “Nenhuma”.
        </p>
        <PrintButton />
      </div>
      <ReportSheet
        actions={data.actions}
        agencyName={context.workspaceName}
        clientName={client.name}
        highlight={data.report.highlight}
        managementStart={data.clientContext.managementStart}
        nextSteps={data.nextSteps}
        period={data.period}
        targets={data.targets}
        template={data.template}
        view={data.view}
      />
    </main>
  );
}
