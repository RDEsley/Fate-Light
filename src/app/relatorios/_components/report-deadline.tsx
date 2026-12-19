import { Icon } from "@/components/ui/icon";
import { alertDeadline } from "@/features/alerts/board";

/** Prazo de envio com ícone e texto, na lista geral e na página de resultados do cliente. */
export function ReportDeadline({ date, today }: { date: string; today: string }) {
  const deadline = alertDeadline(date, today);
  return (
    <span className="report-pending__deadline" data-tone={deadline.tone}>
      <Icon className="size-3.5" name={deadline.tone === "danger" ? "alert-circle" : "calendar"} />
      {deadline.label}
    </span>
  );
}
