import { toReportStatus, type ReportStatus } from "./status";

/** O que existe de um cliente num mês: números importados, relatório ou os dois. */
export type MonthAvailability = {
  hasMetrics: boolean;
  reportId: string | null;
  status: ReportStatus | null;
};

/** Meses do cliente indexados pelo primeiro dia (`YYYY-MM-01`). */
export type ClientMonths = Record<string, MonthAvailability>;

type MetricsRow = { client_id: string; period_kind: string; period_start: string };
type ReportRow = {
  client_id: string;
  id: string;
  period_kind: string;
  period_start: string;
  status: string;
};

/**
 * Agrupa por cliente os meses que podem virar relatório. Mês sem número nem relatório fica de
 * fora: não há o que mostrar ao cliente, então o seletor nem oferece a opção. Semanas e a linha
 * de base não entram, porque o seletor é mensal.
 */
export function monthsByClient(metrics: MetricsRow[], reports: ReportRow[]) {
  const result: Record<string, ClientMonths> = {};
  const slot = (clientId: string, start: string) => {
    const months = (result[clientId] ??= {});
    return (months[start] ??= { hasMetrics: false, reportId: null, status: null });
  };
  for (const row of metrics) {
    if (row.period_kind === "month") slot(row.client_id, row.period_start).hasMetrics = true;
  }
  for (const row of reports) {
    if (row.period_kind !== "month") continue;
    const month = slot(row.client_id, row.period_start);
    month.reportId = row.id;
    month.status = toReportStatus(row.status);
  }
  return result;
}

/** Mês mais recente disponível, de preferência o pedido (vindo do lembrete ou do link). */
export function initialMonth(months: ClientMonths, requested?: string | null) {
  if (requested && months[requested]) return requested;
  return Object.keys(months).sort().at(-1) ?? null;
}

/** Vizinhos de um mês entre os que têm algo, para navegar sem cair em mês vazio. */
export function neighborMonths(available: string[], current: string) {
  const sorted = [...new Set(available)].sort();
  const index = sorted.indexOf(current);
  if (index === -1) return { next: null, previous: null };
  return { next: sorted[index + 1] ?? null, previous: sorted[index - 1] ?? null };
}
