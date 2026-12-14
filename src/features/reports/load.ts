import "server-only";

import { isoDateOfInstant } from "@/features/mvp/format";
import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { managementStart } from "./forms";
import { billingAnchorFor } from "./reminder";

type Context = Awaited<ReturnType<typeof requireWorkspaceContext>>;

export const reportSettingsColumns =
  "client_id, report_key, template, cycle_start_day, management_started_on, target_cost_per_result, target_roas, reminder_frequency, reminder_anchor, reminder_day_of_month, reminder_weekday, reminder_lead_days, reminder_active_from";

export const metricsColumns =
  "id, period_kind, period_start, period_end, spend, impressions, clicks, conversions, revenue, breakdowns, internal_note, source";

export const reportColumns =
  "id, client_id, period_kind, period_start, period_end, template, status, sent_on, highlight, actions, next_steps, updated_at";

/**
 * Tudo o que a ficha de resultados de um cliente usa, numa ida ao banco. `unavailable` indica
 * que as tabelas do módulo não responderam (migration ainda não aplicada, falha de rede): a tela
 * avisa em vez de mostrar "nenhum relatório" e botões que falhariam.
 */
export async function loadClientReportContext(context: Context, clientId: string) {
  const [client, settings, metrics, reports, contracts, directory, services, charges] =
    await Promise.all([
      context.supabase
        .from("clients")
        .select("id, name, commercial_status, archived_at")
        .eq("id", clientId)
        .eq("workspace_id", context.workspaceId)
        .maybeSingle(),
      context.supabase
        .from("client_report_settings")
        .select(reportSettingsColumns)
        .eq("client_id", clientId)
        .eq("workspace_id", context.workspaceId)
        .maybeSingle(),
      context.supabase
        .from("client_report_metrics")
        .select(metricsColumns)
        .eq("client_id", clientId)
        .eq("workspace_id", context.workspaceId)
        .order("period_start"),
      context.supabase
        .from("client_reports")
        .select(reportColumns)
        .eq("client_id", clientId)
        .eq("workspace_id", context.workspaceId)
        .order("period_start", { ascending: false }),
      context.supabase
        .from("client_contracts")
        .select("starts_on")
        .eq("client_id", clientId)
        .eq("workspace_id", context.workspaceId)
        .is("archived_at", null)
        .order("starts_on")
        .limit(1),
      context.supabase
        .from("client_directory")
        .select("first_paid_at")
        .eq("id", clientId)
        .eq("workspace_id", context.workspaceId)
        .maybeSingle(),
      context.supabase
        .from("client_services")
        .select("id, status, billing_type, next_due_date")
        .eq("client_id", clientId)
        .eq("workspace_id", context.workspaceId),
      context.supabase
        .from("charges")
        .select("client_service_id, due_date, billing_day, status")
        .eq("client_id", clientId)
        .eq("workspace_id", context.workspaceId)
        .not("due_date", "is", null)
        .order("due_date", { ascending: false })
        .limit(24),
    ]);

  const metricsRows = metrics.data ?? [];
  const firstPaidAt = directory.data?.first_paid_at ?? null;
  return {
    billing: billingAnchorFor(services.data ?? [], charges.data ?? []),
    client: client.data,
    managementStart: managementStart({
      contractStart: contracts.data?.[0]?.starts_on ?? null,
      firstMetricsPeriod:
        metricsRows.find((row) => row.period_kind !== "baseline")?.period_start ?? null,
      firstPaidOn: firstPaidAt ? isoDateOfInstant(firstPaidAt, context.workspaceTimezone) : null,
      override: settings.data?.management_started_on ?? null,
    }),
    metrics: metricsRows,
    reports: reports.data ?? [],
    services: services.data ?? [],
    settings: settings.data,
    unavailable: Boolean(settings.error || metrics.error || reports.error),
  };
}

export type ClientReportContext = Awaited<ReturnType<typeof loadClientReportContext>>;
