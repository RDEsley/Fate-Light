"use server";

import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  alertRecurrenceValues,
  nextAlertDate,
  parseAlertRecurrence,
} from "@/features/alerts/board";
import { addDays, isoDateInTimeZone } from "@/features/mvp/format";
import { undoToken } from "@/features/undo/token";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

const manualAlertSchema = z.object({
  amount: z.coerce.number().min(0).max(9_999_999_999_999).multipleOf(0.01).default(0),
  clientId: z.uuid().optional(),
  dueOn: z.iso.date(),
  notes: z.string().trim().max(1000).optional(),
  recurrence: z.enum(alertRecurrenceValues).default("none"),
  severity: z.enum(["danger", "warning"]),
  title: z.string().trim().min(2).max(120),
});

/**
 * Destino depois de resolver ou excluir: a central, ou a ficha de onde o clique saiu. Só uma
 * ficha de cliente é aceita, para o formulário não virar um redirecionamento aberto.
 */
function alertReturnTo(formData: FormData) {
  const value = formData.get("returnTo");
  return typeof value === "string" && /^\/clientes\/[0-9a-f-]{36}$/i.test(value)
    ? value
    : "/alertas";
}

/** Na ficha os estados levam o prefixo `alert-`, para não colidir com os do próprio cliente. */
function withStatus(path: string, status: string): Route {
  if (path === "/alertas") return `/alertas?status=${status.replace(/^alert-/, "")}` as Route;
  return `${path}?status=${status}#lembretes` as Route;
}

/** A central e as fichas, que listam os lembretes vinculados a cada cliente. */
function revalidateAlertSurfaces() {
  revalidatePath("/alertas");
  revalidatePath("/clientes/[clientId]", "page");
}

export async function createManualAlert(formData: FormData) {
  const parsed = manualAlertSchema.safeParse({
    amount: formData.get("amount") || undefined,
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
  const { data: created, error } = await context.supabase
    .from("manual_alerts")
    .insert({
      amount: parsed.data.amount || null,
      client_id: parsed.data.clientId ?? null,
      due_on: parsed.data.dueOn,
      notes: parsed.data.notes,
      recurrence: parsed.data.recurrence,
      recurrence_anchor_on: parsed.data.dueOn,
      severity: parsed.data.severity,
      title: parsed.data.title,
      workspace_id: context.workspaceId,
    })
    .select("id")
    .single();
  if (error || !created) redirect("/alertas?status=error");
  revalidateAlertSurfaces();
  // O lembrete novo abre em destaque na lista, para o usuário ver onde ele entrou.
  redirect(`/alertas?focus=manual-${created.id}&status=created` as Route);
}

/** Edita um lembrete ainda aberto; o filtro por workspace e estado vem da sessão, não do form. */
export async function updateManualAlert(formData: FormData) {
  const parsed = manualAlertSchema.extend({ id: z.uuid() }).safeParse({
    amount: formData.get("amount") || undefined,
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
      amount: parsed.data.amount || null,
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
  redirect(`/alertas?focus=manual-${parsed.data.id}&status=updated` as Route);
}

/** Exclui um lembrete aberto. Resolvido fica no histórico do banco e não é apagado aqui. */
export async function deleteManualAlert(formData: FormData) {
  const id = z.uuid().safeParse(formData.get("id"));
  const back = alertReturnTo(formData);
  if (!id.success) redirect(withStatus(back, "error"));
  const context = await requireWorkspaceContext();
  const { data, error } = await context.supabase
    .from("manual_alerts")
    .delete()
    .eq("id", id.data)
    .eq("workspace_id", context.workspaceId)
    .eq("state", "open")
    .select("id")
    .maybeSingle();
  if (error) redirect(withStatus(back, "error"));
  revalidateAlertSurfaces();
  if (!data) redirect(withStatus(back, "alert-not-open"));
  redirect(withStatus(back, "alert-deleted"));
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
  redirect(`/alertas?focus=manual-${parsed.data.id}&status=snoozed` as Route);
}

/**
 * Resolve um lembrete e, se ele se repete, agenda a próxima ocorrência na mesma transação
 * (`resolve_manual_alert`): ou as duas coisas acontecem, ou nenhuma. Um segundo envio não
 * encontra linha aberta e não duplica a série.
 */
export async function resolveManualAlert(formData: FormData) {
  const id = z.uuid().safeParse(formData.get("id"));
  const back = alertReturnTo(formData);
  if (!id.success) redirect(withStatus(back, "error"));
  const context = await requireWorkspaceContext();
  const { data: current, error: currentError } = await context.supabase
    .from("manual_alerts")
    .select("due_on, recurrence, recurrence_anchor_on")
    .eq("id", id.data)
    .eq("workspace_id", context.workspaceId)
    .eq("state", "open")
    .maybeSingle();
  if (currentError) redirect(withStatus(back, "error"));
  if (!current) {
    revalidateAlertSurfaces();
    redirect(withStatus(back, "alert-resolved"));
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
  if (error || data === "not_found") redirect(withStatus(back, "error"));
  if (data === "repeated") redirect(withStatus(back, "alert-repeated"));
  // Sem repetição, resolver é só fechar: o aviso oferece reabrir. Na série, o próximo já
  // foi criado e desfazer exigiria apagá-lo, então ali não há "Desfazer".
  redirect(withStatus(back, `alert-resolved&undo=${undoToken("alert", id.data)}`));
}
