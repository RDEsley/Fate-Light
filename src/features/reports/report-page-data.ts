import "server-only";

import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { loadClientReportContext, reportColumns } from "./load";
import { periodFor, type ReportPeriodKind } from "./periods";
import { readActions, readNextSteps, type ReportTemplate } from "./schema";
import { buildReportView } from "./view";

type Context = Awaited<ReturnType<typeof requireWorkspaceContext>>;

function toNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

/** Relatório, números do cliente e a visão pronta, para a edição e a impressão. */
export async function loadReportPage(context: Context, reportId: string) {
  const { data: report } = await context.supabase
    .from("client_reports")
    .select(reportColumns)
    .eq("id", reportId)
    .eq("workspace_id", context.workspaceId)
    .maybeSingle();
  if (!report) return null;
  const clientContext = await loadClientReportContext(context, report.client_id);
  if (!clientContext.client) return null;
  const template = (
    report.template === "ecommerce" ? "ecommerce" : "local_service"
  ) as ReportTemplate;
  const period = periodFor(report.period_kind as ReportPeriodKind, report.period_start);
  const targets = {
    costPerResult: toNumber(clientContext.settings?.target_cost_per_result),
    roas: toNumber(clientContext.settings?.target_roas),
  };
  return {
    actions: readActions(report.actions),
    clientContext,
    nextSteps: readNextSteps(report.next_steps),
    period,
    report,
    targets,
    template,
    view: buildReportView({
      managementStart: clientContext.managementStart,
      metrics: clientContext.metrics,
      period,
      targets,
      template,
    }),
  };
}
