import type { Route } from "next";

import type { AttentionItem } from "@/features/alerts/attention";
import { addDays, formatDatePtBr } from "@/features/mvp/format";
import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { periodLabel } from "./periods";
import {
  allServicesPaused,
  billingAnchorFor,
  dueReportReminders,
  type ReminderAnchor,
  type ReminderFrequency,
} from "./reminder";

type Context = Awaited<ReturnType<typeof requireWorkspaceContext>>;

type SettingsRow = {
  client_id: string;
  clients: { archived_at: string | null; commercial_status: string; name: string } | null;
  cycle_start_day: number | null;
  reminder_active_from: string | null;
  reminder_anchor: string;
  reminder_day_of_month: number | null;
  reminder_frequency: string;
  reminder_lead_days: number;
  reminder_weekday: number | null;
};

/** Link do relatório do período: abre o existente ou cria o rascunho já no período certo. */
export function reportPeriodHref(
  clientId: string,
  period: { kind: string; start: string },
  reportId?: string | null,
) {
  if (reportId) return `/relatorios/${reportId}` as Route;
  return `/relatorios?cliente=${clientId}&periodo=${period.kind}.${period.start}#novo-relatorio` as Route;
}

/**
 * Itens da Central de atenção para relatórios a enviar (ADR-0039). Derivados a cada leitura:
 * configuração do cliente + vencimento das cobranças recorrentes + situação do relatório do
 * período. Cliente que não está ativo, arquivado ou com todos os serviços pausados não gera
 * lembrete. Se as tabelas do módulo ainda não existem, a central segue sem estes itens.
 */
export async function loadReportReminderItems(
  context: Context,
  today: string,
  horizonEnd: string,
): Promise<AttentionItem[]> {
  const { data: settingsRows } = await context.supabase
    .from("client_report_settings")
    .select(
      "client_id, cycle_start_day, reminder_frequency, reminder_anchor, reminder_day_of_month, reminder_weekday, reminder_lead_days, reminder_active_from, clients(name, commercial_status, archived_at)",
    )
    .eq("workspace_id", context.workspaceId);
  const settings = ((settingsRows ?? []) as SettingsRow[]).filter(
    (row) =>
      row.reminder_frequency !== "off" &&
      row.clients?.commercial_status === "active" &&
      !row.clients.archived_at,
  );
  if (!settings.length) return [];

  const clientIds = settings.map((row) => row.client_id);
  // Cobranças de dois meses atrás até o mês seguinte bastam para achar o vencimento de envio.
  const windowStart = addDays(today, -75);
  const windowEnd = addDays(today, 45);
  const [{ data: services }, { data: charges }, { data: reports }] = await Promise.all([
    context.supabase
      .from("client_services")
      .select("id, client_id, status, billing_type, next_due_date")
      .eq("workspace_id", context.workspaceId)
      .in("client_id", clientIds),
    context.supabase
      .from("charges")
      .select("client_id, client_service_id, due_date, billing_day, status")
      .eq("workspace_id", context.workspaceId)
      .in("client_id", clientIds)
      .gte("due_date", windowStart)
      .lte("due_date", windowEnd),
    context.supabase
      .from("client_reports")
      .select("id, client_id, period_kind, period_start, status")
      .eq("workspace_id", context.workspaceId)
      .in("client_id", clientIds)
      .gte("period_start", addDays(today, -100)),
  ]);

  return settings.flatMap((row) => {
    const clientServices = (services ?? []).filter(
      (service) => service.client_id === row.client_id,
    );
    if (allServicesPaused(clientServices)) return [];
    const clientReports = (reports ?? []).filter((report) => report.client_id === row.client_id);
    const kind =
      row.reminder_frequency === "weekly" ? "week" : row.cycle_start_day ? "cycle" : "month";
    const sent = new Set(
      clientReports
        .filter((report) => report.status === "sent" && report.period_kind === kind)
        .map((report) => report.period_start),
    );
    const due = dueReportReminders(
      {
        activeFrom: row.reminder_active_from,
        anchor: row.reminder_anchor as ReminderAnchor,
        cycleStartDay: row.cycle_start_day,
        dayOfMonth: row.reminder_day_of_month,
        frequency: row.reminder_frequency as ReminderFrequency,
        leadDays: row.reminder_lead_days,
        weekday: row.reminder_weekday,
      },
      billingAnchorFor(
        clientServices,
        (charges ?? []).filter((charge) => charge.client_id === row.client_id),
      ),
      today,
      sent,
    );
    const clientName = row.clients?.name ?? "Cliente";
    return due
      .filter((reminder) => reminder.sendOn <= horizonEnd)
      .map((reminder): AttentionItem => {
        const existing = clientReports.find(
          (report) =>
            report.period_kind === reminder.period.kind &&
            report.period_start === reminder.period.start,
        );
        const label = periodLabel(reminder.period);
        const state =
          existing?.status === "reviewed"
            ? "revisado, falta enviar"
            : existing
              ? "rascunho iniciado"
              : "ainda não criado";
        return {
          clientId: row.client_id,
          date: reminder.sendOn,
          href: reportPeriodHref(row.client_id, reminder.period, existing?.id),
          id: `report-${row.client_id}-${reminder.period.start}`,
          meta: `${clientName} · ${state} · enviar até ${formatDatePtBr(reminder.sendOn)}`,
          notes: reminder.usedFallback
            ? "Sem cobrança recorrente: data pelo dia fixo da configuração."
            : null,
          owner: clientName,
          severity: reminder.sendOn <= today ? "danger" : "warning",
          source: "report",
          subject: `Relatório de ${label}`,
          title: `Enviar relatório de ${label}: ${clientName}`,
        };
      });
  });
}
