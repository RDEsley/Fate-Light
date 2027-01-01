import type { Route } from "next";
import Link from "next/link";

import { dismissRepetitionSuggestion } from "@/app/_actions/mvp";
import { Icon } from "@/components/ui/icon";
import { formatDatePtBr } from "@/features/mvp/format";
import type { ExpenseRecurrence } from "@/features/mvp/expense-recurrence";
import type { RepetitionSuggestion } from "@/features/mvp/expense-repetition";

const everyLabel: Record<ExpenseRecurrence, string> = {
  annual: "todo ano",
  bimonthly: "a cada 2 meses",
  monthly: "todo mês",
  quarterly: "a cada 3 meses",
  semiannual: "a cada 6 meses",
};

/** Despesas avulsas que parecem se repetir. Nada muda sem o usuário confirmar no formulário. */
export function RepetitionSuggestions({
  returnTo,
  suggestions,
}: {
  returnTo: string;
  suggestions: RepetitionSuggestion[];
}) {
  if (!suggestions.length) return null;
  return (
    <aside aria-label="Sugestões de recorrência" className="mb-4 grid gap-2">
      {suggestions.map((suggestion) => (
        <div className="helper-note repetition-note" key={suggestion.signature}>
          <Icon className="size-4" name="refresh" />
          <p>
            <strong>{suggestion.description}</strong> parece se repetir{" "}
            {everyLabel[suggestion.frequency]} ({suggestion.occurrences} vezes). Como recorrente,
            ela entra na previsão de caixa.
          </p>
          <div className="repetition-note__actions">
            <Link
              className="button button--secondary button--small"
              href={
                (suggestion.pendingId
                  ? `/despesas?focus=${suggestion.pendingId}`
                  : `/despesas?action=new-expense&repeat=${suggestion.expenseId}#nova-despesa`) as Route
              }
              title={
                suggestion.pendingId
                  ? "Abra a despesa a pagar e ligue a repetição em Editar"
                  : `Próxima em ${formatDatePtBr(suggestion.nextDate)}`
              }
            >
              {suggestion.pendingId ? "Abrir e repetir" : "Transformar em recorrente"}
            </Link>
            <form action={dismissRepetitionSuggestion}>
              <input name="signature" type="hidden" value={suggestion.signature} />
              <input name="returnTo" type="hidden" value={returnTo} />
              <button className="service-action" type="submit">
                Dispensar
              </button>
            </form>
          </div>
        </div>
      ))}
    </aside>
  );
}
