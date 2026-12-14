import { toReportStatus, type ReportStatus } from "./status";

/**
 * O que existe de um cliente num mês: números importados, relatório ou os dois. Para cliente
 * por ciclo de cobrança, o mês é o do início do ciclo (o ciclo de 14/11 a 13/12 fica em
 * novembro) e `start` guarda o dia exato.
 */
export type MonthAvailability = {
  hasMetrics: boolean;
  kind: "cycle" | "month";
  reportId: string | null;
  start: string;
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

const pickable = (kind: string): kind is "cycle" | "month" => kind === "month" || kind === "cycle";

/**
 * Agrupa por cliente os meses que podem virar relatório. Mês sem número nem relatório fica de
 * fora: não há o que mostrar ao cliente, então o seletor nem oferece a opção. Semanas e a linha
 * de base não entram, porque o seletor é mensal. Se um mês tem ciclo e mês civil, vale o ciclo:
 * o cliente passou a ser acompanhado pelo ciclo de cobrança.
 */
export function monthsByClient(metrics: MetricsRow[], reports: ReportRow[]) {
  const byKind: Record<string, Record<"cycle" | "month", ClientMonths>> = {};
  const slot = (clientId: string, kind: "cycle" | "month", start: string) => {
    const kinds = (byKind[clientId] ??= { cycle: {}, month: {} });
    const key = `${start.slice(0, 7)}-01`;
    return (kinds[kind][key] ??= { hasMetrics: false, kind, reportId: null, start, status: null });
  };
  for (const row of metrics) {
    if (pickable(row.period_kind))
      slot(row.client_id, row.period_kind, row.period_start).hasMetrics = true;
  }
  for (const row of reports) {
    if (!pickable(row.period_kind)) continue;
    const month = slot(row.client_id, row.period_kind, row.period_start);
    month.reportId = row.id;
    month.status = toReportStatus(row.status);
  }
  const result: Record<string, ClientMonths> = {};
  for (const [clientId, kinds] of Object.entries(byKind)) {
    result[clientId] = { ...kinds.month, ...kinds.cycle };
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
