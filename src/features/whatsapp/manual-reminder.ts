import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { formatDatePtBr, isoDateOfInstant } from "@/features/mvp/format";

import { normalizeWhatsAppPhone } from "./phone";
import { manualReminderText, reminderKindFor } from "./template";

type WorkspaceContext = Awaited<ReturnType<typeof requireWorkspaceContext>>;

export type ManualReminderSettings = {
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
 * Configuração da mensagem e contato de cada cliente das cobranças listadas. O telefone e o
 * nome do lembrete (ficha → WhatsApp) têm prioridade sobre os do cadastro.
 */
export async function loadManualReminderSources(context: WorkspaceContext, clientIds: string[]) {
  const ids = [...new Set(clientIds)];
  const empty = {
    contacts: new Map<string, ManualReminderContact>(),
    settings: {
      headerImageUrl: null,
      pixKey: null,
      supportContact: null,
    } as ManualReminderSettings,
  };
  if (!ids.length) return empty;

  const [{ data: settings }, { data: clients }, { data: preferences }] = await Promise.all([
    context.supabase
      .from("whatsapp_reminder_settings")
      .select("header_image_url, pix_key, support_contact")
      .eq("workspace_id", context.workspaceId)
      .maybeSingle(),
    context.supabase
      .from("clients")
      .select("id, name, responsible_name, phone")
      .eq("workspace_id", context.workspaceId)
      .in("id", ids),
    context.supabase
      .from("client_whatsapp_preferences")
      .select("client_id, phone, contact_name")
      .eq("workspace_id", context.workspaceId)
      .in("client_id", ids),
  ]);

  const preferenceByClient = new Map((preferences ?? []).map((row) => [row.client_id, row]));
  const contacts = new Map<string, ManualReminderContact>();
  for (const client of clients ?? []) {
    const preference = preferenceByClient.get(client.id);
    contacts.set(client.id, {
      name: greetingName(preference?.contact_name ?? client.responsible_name, client.name),
      phone: normalizeWhatsAppPhone(preference?.phone ?? client.phone),
    });
  }

  return {
    contacts,
    settings: {
      headerImageUrl: settings?.header_image_url ?? null,
      pixKey: settings?.pix_key ?? null,
      supportContact: settings?.support_contact ?? null,
    } satisfies ManualReminderSettings,
  };
}
