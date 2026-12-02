"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  alertRecurrenceValues,
  nextAlertDate,
  parseAlertRecurrence,
} from "@/features/alerts/board";
import { addDays, isoDateInTimeZone } from "@/features/mvp/format";
import { databaseErrorMessage, formErrors } from "@/features/mvp/messages";
import { expenseSchema, optional } from "@/features/mvp/schemas";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { revalidateFinancialSurfaces } from "@/lib/cache/revalidate-financial-surfaces";
import { actionError, rejectSubmission, type ActionState } from "@/lib/forms/action-state";

const manualAlertSchema = z.object({
  clientId: z.uuid().optional(),
  dueOn: z.iso.date(),
  notes: z.string().trim().max(1000).optional(),
  recurrence: z.enum(alertRecurrenceValues).default("none"),
  severity: z.enum(["danger", "warning"]),
  title: z.string().trim().min(2).max(120),
});

/** A central e as fichas, que listam os lembretes vinculados a cada cliente. */
function revalidateAlertSurfaces() {
  revalidatePath("/alertas");
  revalidatePath("/clientes/[clientId]", "page");
}

export async function createManualAlert(formData: FormData) {
  const parsed = manualAlertSchema.safeParse({
    clientId: formData.get("clientId") || undefined,
    dueOn: formData.get("dueOn"),
    notes: formData.get("notes") || undefined,
    recurrence: formData.get("recurrence") || undefined,
    severity: formData.get("severity"),
    title: formData.get("title"),
  });
  if (!parsed.success) redirect("/alertas?status=invalid");

  const context = await requireWorkspaceContext();
  // O cliente não é conferido aqui: a FK composta com o workspace recusa um id alheio.
  const { error } = await context.supabase.from("manual_alerts").insert({
    client_id: parsed.data.clientId ?? null,
    due_on: parsed.data.dueOn,
    notes: parsed.data.notes,
    recurrence: parsed.data.recurrence,
    recurrence_anchor_on: parsed.data.dueOn,
    severity: parsed.data.severity,
    title: parsed.data.title,
    workspace_id: context.workspaceId,
  });
  if (error) redirect("/alertas?status=error");
  revalidateAlertSurfaces();
  redirect("/alertas?status=created");
}

/** Edita um lembrete ainda aberto; o filtro por workspace e estado vem da sessão, não do form. */
export async function updateManualAlert(formData: FormData) {
  const parsed = manualAlertSchema.extend({ id: z.uuid() }).safeParse({
    clientId: formData.get("clientId") || undefined,
    dueOn: formData.get("dueOn"),
    id: formData.get("id"),
    notes: formData.get("notes") || undefined,
    recurrence: formData.get("recurrence") || undefined,
    severity: formData.get("severity"),
    title: formData.get("title"),
  });
  if (!parsed.success) redirect("/alertas?status=invalid");

  const context = await requireWorkspaceContext();
  const { data: current, error: currentError } = await context.supabase
    .from("manual_alerts")
    .select("due_on, recurrence")
    .eq("id", parsed.data.id)
    .eq("workspace_id", context.workspaceId)
    .eq("state", "open")
    .maybeSingle();
  if (currentError) redirect("/alertas?status=error");
  if (!current) {
    revalidateAlertSurfaces();
    redirect("/alertas?status=not-open");
  }
  // Uma data nova, ou a repetição que acaba de ser ligada, começa outra série. Corrigir só o
  // título de um lembrete adiado não pode mudar o dia das próximas ocorrências.
  const startsSeries = current.due_on !== parsed.data.dueOn || current.recurrence === "none";
  const { data, error } = await context.supabase
    .from("manual_alerts")
    .update({
      ...(startsSeries ? { recurrence_anchor_on: parsed.data.dueOn } : {}),
      client_id: parsed.data.clientId ?? null,
      due_on: parsed.data.dueOn,
      notes: parsed.data.notes ?? null,
      recurrence: parsed.data.recurrence,
      severity: parsed.data.severity,
      title: parsed.data.title,
    })
    .eq("id", parsed.data.id)
    .eq("workspace_id", context.workspaceId)
    .eq("state", "open")
    .select("id")
    .maybeSingle();
  if (error) redirect("/alertas?status=error");
  revalidateAlertSurfaces();
  if (!data) redirect("/alertas?status=not-open");
  redirect("/alertas?status=updated");
}

/** Exclui um lembrete aberto. Resolvido fica no histórico do banco e não é apagado aqui. */
export async function deleteManualAlert(formData: FormData) {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) redirect("/alertas?status=error");
  const context = await requireWorkspaceContext();
  const { data, error } = await context.supabase
    .from("manual_alerts")
    .delete()
    .eq("id", id.data)
    .eq("workspace_id", context.workspaceId)
    .eq("state", "open")
    .select("id")
    .maybeSingle();
  if (error) redirect("/alertas?status=error");
  revalidateAlertSurfaces();
  if (!data) redirect("/alertas?status=not-open");
  redirect("/alertas?status=deleted");
}

const snoozeSchema = z.object({
  days: z.enum(["1", "7", "30"]),
  id: z.uuid(),
});

/**
 * Adia um lembrete a partir de hoje, não da data antiga: adiar "7 dias" um lembrete que
 * venceu há um mês tem de tirá-lo do atraso, e não mantê-lo vencido.
 */
export async function snoozeManualAlert(formData: FormData) {
  const parsed = snoozeSchema.safeParse({
    days: formData.get("days"),
    id: formData.get("id"),
  });
  if (!parsed.success) redirect("/alertas?status=error");

  const context = await requireWorkspaceContext();
  const dueOn = addDays(isoDateInTimeZone(context.workspaceTimezone), Number(parsed.data.days));
  const { data, error } = await context.supabase
    .from("manual_alerts")
    .update({ due_on: dueOn })
    .eq("id", parsed.data.id)
    .eq("workspace_id", context.workspaceId)
    .eq("state", "open")
    .select("id")
    .maybeSingle();
  if (error) redirect("/alertas?status=error");
  revalidateAlertSurfaces();
  if (!data) redirect("/alertas?status=not-open");
  redirect("/alertas?status=snoozed");
}

const expenseLabels = { description: "Descrição da despesa" };

/**
 * Transforma um lembrete em despesa (ADR-0029). Os campos e as regras são os do cadastro comum
 * de despesa; a gravação e a remoção do lembrete acontecem juntas no banco
 * (`convert_manual_alert_to_expense`).
 */
export async function convertAlertToExpense(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const alertId = z.uuid().safeParse(formData.get("alertId"));
  if (!alertId.success) return actionError("Lembrete não identificado. Recarregue a página.");
  const values = expenseSchema.safeParse({
    amount: formData.get("amount"),
    category: formData.get("category"),
    clientEntityId: formData.get("clientEntityId"),
    clientId: formData.get("clientId"),
    description: formData.get("description"),
    dueDate: formData.get("dueDate"),
    enableRecurrence: formData.get("enableRecurrence") === "on",
    expenseType: formData.get("expenseType"),
    notes: formData.get("notes"),
    status: formData.get("status"),
  });
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, expenseLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const context = await requireWorkspaceContext();
  // Mesma regra do cadastro comum: despesa já paga não pode ter data futura.
  if (
    values.data.status === "paid" &&
    values.data.dueDate > isoDateInTimeZone(context.workspaceTimezone)
  ) {
    const message =
      "Pagamento registrado não pode ter data futura. Deixe pendente e dê baixa quando o dinheiro entrar.";
    return rejectSubmission(formData, message, { dueDate: message });
  }
  const { data, error } = await context.supabase.rpc("convert_manual_alert_to_expense", {
    p_alert_id: alertId.data,
    p_amount: values.data.amount,
    p_category: values.data.category,
    p_client_entity_id: values.data.clientEntityId || undefined,
    p_client_id: values.data.clientId || undefined,
    p_description: values.data.description,
    p_due_date: values.data.dueDate,
    p_enable_recurrence: values.data.enableRecurrence && values.data.expenseType === "fixed",
    p_expense_type: values.data.expenseType,
    p_notes: optional(values.data.notes) ?? undefined,
    p_status: values.data.status,
  });
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  const status =
    data && typeof data === "object" && "status" in data ? String(data.status) : "error";
  if (status === "not_open" || status === "not_found") {
    revalidateAlertSurfaces();
    redirect("/alertas?status=not-open");
  }
  if (status === "not_convertible") {
    return actionError("Este lembrete acompanha uma cobrança e não pode virar despesa.");
  }
  if (status !== "converted") return rejectSubmission(formData, databaseErrorMessage(null));
  revalidateAlertSurfaces();
  revalidateFinancialSurfaces({ clientId: values.data.clientId || null, includeExpenses: true });
  redirect("/alertas?status=converted");
}

/**
 * Resolve um lembrete e, se ele se repete, agenda a próxima ocorrência na mesma transação
 * (`resolve_manual_alert`): ou as duas coisas acontecem, ou nenhuma. Um segundo envio não
 * encontra linha aberta e não duplica a série.
 */
export async function resolveManualAlert(formData: FormData) {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) redirect("/alertas?status=error");
  const context = await requireWorkspaceContext();
  const { data: current, error: currentError } = await context.supabase
    .from("manual_alerts")
    .select("due_on, recurrence, recurrence_anchor_on")
    .eq("id", id.data)
    .eq("workspace_id", context.workspaceId)
    .eq("state", "open")
    .maybeSingle();
  if (currentError) redirect("/alertas?status=error");
  if (!current) {
    revalidateAlertSurfaces();
    redirect("/alertas?status=resolved");
  }

  const nextDue = nextAlertDate(
    { anchorOn: current.recurrence_anchor_on, dueOn: current.due_on },
    parseAlertRecurrence(current.recurrence),
    isoDateInTimeZone(context.workspaceTimezone),
  );
  const { data, error } = await context.supabase.rpc("resolve_manual_alert", {
    p_alert_id: id.data,
    ...(nextDue ? { p_next_due_on: nextDue } : {}),
  });
  revalidateAlertSurfaces();
  if (error || data === "not_found") redirect("/alertas?status=error");
  redirect(data === "repeated" ? "/alertas?status=repeated" : "/alertas?status=resolved");
}
