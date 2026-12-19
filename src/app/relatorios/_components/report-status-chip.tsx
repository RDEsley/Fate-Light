import { Icon } from "@/components/ui/icon";
import { reportStatusInfo, type ReportStatus } from "@/features/reports/status";

/** Situação do relatório com ícone e texto, para não depender só da cor. */
export function ReportStatusChip({ status }: { status: ReportStatus }) {
  const info = reportStatusInfo[status];
  return (
    <span className={info.className}>
      <Icon className="size-3.5" name={info.icon} /> {info.label}
    </span>
  );
}
