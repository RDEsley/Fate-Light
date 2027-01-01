import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { formatDatePtBr, isoDateOfInstant } from "@/features/mvp/format";

import { parseMessageImageMode, resolveMessageImage } from "./message-image";
import { normalizeWhatsAppPhone } from "./phone";
import { manualReminderText, reminderKindFor } from "./template";

type WorkspaceContext = Awaited<ReturnType<typeof requireWorkspaceContext>>;

export type ManualReminderSettings = {
  footer: string | null;
  /** Imagem já resolvida: a padrão, a enviada (URL assinada) ou nenhuma. */
  headerImageUrl: string | null;
  pixKey: string | null;
  supportContact: string | null;
};

export type ManualReminderContact = { name: string; phone: string | null };

export type ManualReminderCharge = {
  clientId: string;
  description: string;
  dueDate: string | null;
  grossTotal: number | string | null;
  remindedAt: string | null;
  status: string;
};

/**
 * Dados do botão "Cobrar" de uma cobrança (ADR-0037). Só cobrança pendente, com data e valor,
 * tem o que cobrar: sem data não há vencimento para citar, e R$ 0 é cortesia.
 */
export function buildManualReminder(
  charge: ManualReminderCharge,
  contact: ManualReminderContact | undefined,
  settings: ManualReminderSettings,
  today: string,
  timeZone: string,
) {
  if (charge.status !== "pending" || !charge.dueDate) return null;
  if (Number(charge.grossTotal ?? 0) <= 0) return null;

  const remindedOn = charge.remindedAt ? isoDateOfInstant(charge.remindedAt, timeZone) : null;
  return {
    clientId: charge.clientId,
    imageUrl: settings.headerImageUrl,
    phone: contact?.phone ?? null,
    remindedLabel: remindedOn
      ? remindedOn === today
        ? "hoje"
        : `em ${formatDatePtBr(remindedOn)}`
      : null,
    text: manualReminderText(reminderKindFor(charge.dueDate, today), {
      amount: charge.grossTotal ?? 0,
      contactName: contact?.name ?? "",
      description: charge.description,
      dueDate: charge.dueDate,
      footer: settings.footer,
      pixKey: settings.pixKey,
      supportContact: settings.supportContact,
    }),
  };
}

/**
 * Pessoa de contato é chamada pelo primeiro nome; sem ela, a empresa vai pelo nome inteiro
 * ("Olá, Studio!" soava como erro).
 */
export function greetingName(contactName: string | null | undefined, clientName: string) {
  const person = contactName?.trim().split(/\s+/)[0];
  return person || clientName.trim();
}

/**
 * Configuração da mensagem, contato de cada cliente e último lembrete de cada cobrança pendente
 * da tela. O telefone e o nome do lembrete (ficha → WhatsApp) têm prioridade sobre os do cadastro.
 *
 * Rodapé e escolha de imagem são lidos à parte e com tolerância a erro: se o app for publicado
 * antes da migration, a mensagem sai sem rodapé e com a imagem padrão, em vez de derrubar
 * Cobranças e a ficha do cliente.
 */
export async function loadManualReminderSources(
  context: WorkspaceContext,
  charges: Array<{ clientId: string; id: string }>,
) {
  const clientIds = [...new Set(charges.map((charge) => charge.clientId).filter(Boolean))];
  const chargeIds = charges.map((charge) => charge.id);
  const remindedAt = new Map<string, string>();
  const contacts = new Map<string, ManualReminderContact>();
  const settings: ManualReminderSettings = {
    footer: null,
    headerImageUrl: null,
    pixKey: null,
    supportContact: null,
  };
  if (!clientIds.length) return { contacts, remindedAt, settings };

  const [baseSettings, extraSettings, { data: clients }, { data: preferences }, reminders] =
    await Promise.all([
      context.supabase
        .from("whatsapp_reminder_settings")
        .select("pix_key, support_contact")
        .eq("workspace_id", context.workspaceId)
        .maybeSingle(),
      context.supabase
        .from("whatsapp_reminder_settings")
        .select("message_footer, message_image")
        .eq("workspace_id", context.workspaceId)
        .maybeSingle(),
      context.supabase
        .from("clients")
        .select("id, name, responsible_name, phone")
        .eq("workspace_id", context.workspaceId)
        .in("id", clientIds),
      context.supabase
        .from("client_whatsapp_preferences")
        .select("client_id, phone, contact_name")
        .eq("workspace_id", context.workspaceId)
        .in("client_id", clientIds),
      context.supabase
        .from("charges")
        .select("id, reminded_at")
        .eq("workspace_id", context.workspaceId)
        .in("id", chargeIds),
    ]);

  settings.pixKey = baseSettings.data?.pix_key ?? null;
  settings.supportContact = baseSettings.data?.support_contact ?? null;
  const extra = extraSettings.error ? null : extraSettings.data;
  settings.footer = extra?.message_footer ?? null;
  settings.headerImageUrl = await resolveMessageImage(
    context,
    parseMessageImageMode(extra?.message_image),
  );
  for (const row of reminders.error ? [] : (reminders.data ?? [])) {
    if (row.reminded_at) remindedAt.set(row.id, row.reminded_at);
  }

  const preferenceByClient = new Map((preferences ?? []).map((row) => [row.client_id, row]));
  for (const client of clients ?? []) {
    const preference = preferenceByClient.get(client.id);
    contacts.set(client.id, {
      name: greetingName(preference?.contact_name ?? client.responsible_name, client.name),
      phone: normalizeWhatsAppPhone(preference?.phone ?? client.phone),
    });
  }

  return { contacts, remindedAt, settings };
}
