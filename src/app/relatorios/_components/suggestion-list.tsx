import { Icon, type IconName } from "@/components/ui/icon";
import type { ReportSuggestion } from "@/features/reports/suggestions";

const toneIcons: Record<ReportSuggestion["tone"], IconName> = {
  info: "info",
  positive: "thumbs-up",
  warning: "alert",
};

/** Sugestões determinísticas como apoio ao texto. Nada é aplicado sozinho. */
export function SuggestionList({ suggestions }: { suggestions: ReportSuggestion[] }) {
  if (!suggestions.length) {
    return (
      <p className="text-muted mt-3 text-sm">
        Nada fora do comum neste período. Conte o que foi feito e o próximo passo.
      </p>
    );
  }
  return (
    <ul className="report-suggestions">
      {suggestions.map((suggestion) => (
        <li className="report-suggestion" data-tone={suggestion.tone} key={suggestion.id}>
          <Icon className="size-4 shrink-0" name={toneIcons[suggestion.tone]} />
          <span>
            <strong>{suggestion.title}</strong>
            <span className="block">{suggestion.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
