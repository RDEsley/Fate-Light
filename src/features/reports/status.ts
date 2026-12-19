import type { IconName } from "@/components/ui/icon";

export const reportStatuses = ["draft", "reviewed", "sent"] as const;
export type ReportStatus = (typeof reportStatuses)[number];

/** Rascunho é neutro, revisado pede o envio (atenção) e enviado é o positivo. */
export const reportStatusInfo: Record<
  ReportStatus,
  {
    className: string;
    icon: IconName;
    label: string;
    plural: string;
    tone: "muted" | "positive" | "warning";
  }
> = {
  draft: {
    className: "entity-chip entity-chip--muted",
    icon: "edit",
    label: "Rascunho",
    plural: "Rascunhos",
    tone: "muted",
  },
  reviewed: {
    className: "entity-chip entity-chip--warning",
    icon: "eye",
    label: "Revisado",
    plural: "Revisados",
    tone: "warning",
  },
  sent: {
    className: "entity-chip entity-chip--positive",
    icon: "check-circle",
    label: "Enviado",
    plural: "Enviados",
    tone: "positive",
  },
};

export function toReportStatus(value: unknown): ReportStatus {
  return reportStatuses.find((status) => status === value) ?? "draft";
}
