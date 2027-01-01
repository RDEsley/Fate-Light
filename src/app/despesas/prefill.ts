import "server-only";

import { loadRenewalExpenses } from "@/features/domains/domain-list-request";
import { suggestRepetitions } from "@/features/mvp/expense-repetition";
import { addDays } from "@/features/mvp/format";
import { uuidParameter } from "@/features/search/list-query";
import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import type { ExpenseFormDefaults } from "./expense-form";

type WorkspaceContext = Awaited<ReturnType<typeof requireWorkspaceContext>>;

/** Quinze meses cobrem três ocorrências semestrais sem ler o histórico inteiro. */
const historyDays = 460;
const maximumSuggestions = 3;

async function loadRepeatCandidates(context: WorkspaceContext, today: string) {
  const [expenses, dismissed] = await Promise.all([
    fetchAllRows((from, to) =>
      context.supabase
        .from("expenses")
        .select(
          "id, description, amount, due_date, status, client_id, recurrence_group_id, recurrence_active",
        )
        .eq("workspace_id", context.workspaceId)
        .gte("due_date", addDays(today, -historyDays))
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      context.supabase
        .from("expense_suggestion_dismissals")
        .select("signature")
        .eq("workspace_id", context.workspaceId)
        .order("signature")
        .range(from, to),
    ),
  ]);
  // Sem a lista de dispensas, sugerir de novo o que já foi recusado incomoda mais que ajuda.
  if (expenses.error || dismissed.error) return [];
  return suggestRepetitions(
    expenses.data,
    new Set(dismissed.data.map((row) => row.signature)),
    today,
  );
}

export async function loadRepetitionSuggestions(context: WorkspaceContext, today: string) {
  return (await loadRepeatCandidates(context, today)).slice(0, maximumSuggestions);
}

/** Dados iniciais da despesa nova, quando ela nasce de um domínio ou de uma despesa repetida. */
export async function loadExpensePrefill(
  context: WorkspaceContext,
  source: { domain?: string; product?: string; repeat?: string },
  today: string,
): Promise<{
  defaults?: ExpenseFormDefaults;
  domainId?: string;
  existingId?: string;
  productId?: string;
} | null> {
  const productId = uuidParameter(source.product);
  if (productId) return { productId };
  const domainId = uuidParameter(source.domain);
  if (domainId) {
    const { data: domain } = await context.supabase
      .from("domains")
      .select("id, domain, cost, expires_on, client_id, client_entity_id")
      .eq("id", domainId)
      .eq("workspace_id", context.workspaceId)
      .eq("status", "active")
      .maybeSingle();
    if (!domain) return null;
    const existing = (await loadRenewalExpenses(context, [domain])).get(domain.id);
    if (existing) return { existingId: existing.id };
    return {
      defaults: {
        amount: domain.cost ? String(domain.cost) : "",
        category: "domains",
        clientEntityId: domain.client_entity_id ?? "",
        clientId: domain.client_id ?? "",
        description: `Renovação de ${domain.domain}`.slice(0, 200),
        dueDate: domain.expires_on,
        expenseType: "variable",
      },
      domainId: domain.id,
    };
  }

  const repeatId = uuidParameter(source.repeat);
  if (!repeatId) return null;
  const [suggestions, { data: expense }] = await Promise.all([
    loadRepeatCandidates(context, today),
    context.supabase
      .from("expenses")
      .select("id, description, amount, category, client_id, client_entity_id, notes")
      .eq("id", repeatId)
      .eq("workspace_id", context.workspaceId)
      .maybeSingle(),
  ]);
  const suggestion = suggestions.find((item) => item.expenseId === repeatId);
  if (!suggestion || !expense) return null;
  return {
    defaults: {
      amount: String(expense.amount),
      category: expense.category,
      clientEntityId: expense.client_entity_id ?? "",
      clientId: expense.client_id ?? "",
      description: expense.description,
      dueDate: suggestion.nextDate,
      enableRecurrence: true,
      expenseType: "fixed",
      notes: expense.notes ?? "",
      recurrenceFrequency: suggestion.frequency,
    },
  };
}
