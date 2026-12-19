import type { Metadata } from "next";

import { AccountShell } from "@/app/_components/account-shell";
import { SettingsTabs } from "@/app/_components/settings-tabs";
import { parseMessageImageMode, resolveMessageImage } from "@/features/whatsapp/message-image";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { DeliveryList } from "./delivery-list";
import { WhatsAppSettingsForm } from "./whatsapp-settings-form";

export const metadata: Metadata = { title: "WhatsApp" };

export default async function WhatsAppSettingsPage() {
  const context = await requireWorkspaceContext();
  const { guest, supabase, workspaceId, workspaceTimezone } = context;

  const [{ data: baseSettings }, extra, { data: hasToken }, { data: deliveries }, customImage] =
    await Promise.all([
      supabase
        .from("whatsapp_reminder_settings")
        .select(
          "enabled, phone_number_id, template_language, template_before, template_due, template_overdue, days_before, days_after, header_image_url, pix_key, support_contact",
        )
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      // À parte: se o app sair antes da migration, a tela abre sem rodapé e com a imagem padrão.
      supabase
        .from("whatsapp_reminder_settings")
        .select("message_footer, message_image")
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      // No modo visitante o RPC é recusado; sem token salvo é a leitura correta.
      supabase.rpc("has_whatsapp_access_token"),
      supabase
        .from("whatsapp_reminder_deliveries")
        .select(
          "id, kind, status, due_date, recipient_phone, contact_name, error_message, sent_at, status_at, created_at, clients(name)",
        )
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(30),
      // A imagem já enviada, se houver, para a prévia de "Minha imagem".
      resolveMessageImage(context, "custom"),
    ]);
  const settings = baseSettings
    ? {
        ...baseSettings,
        message_footer: extra.error ? null : (extra.data?.message_footer ?? null),
        message_image: parseMessageImageMode(extra.error ? null : extra.data?.message_image),
      }
    : null;

  return (
    <AccountShell description="A mensagem de cobrança que seus clientes recebem." title="WhatsApp">
      <div className="settings-layout">
        <aside className="settings-layout__nav">
          <SettingsTabs />
        </aside>

        <div className="settings-layout__content">
          <WhatsAppSettingsForm
            customImageUrl={customImage}
            hasToken={hasToken === true}
            readOnly={guest}
            settings={settings ?? null}
          />
          {deliveries?.length || settings?.enabled ? (
            <DeliveryList
              deliveries={(deliveries ?? []).map((delivery) => ({
                clientName: delivery.clients?.name ?? delivery.contact_name,
                contactName: delivery.contact_name,
                createdAt: delivery.created_at,
                dueDate: delivery.due_date,
                error: delivery.error_message,
                id: delivery.id,
                kind: delivery.kind,
                phone: delivery.recipient_phone,
                status: delivery.status,
                statusAt: delivery.status_at,
              }))}
              timeZone={workspaceTimezone}
            />
          ) : null}
        </div>
      </div>
    </AccountShell>
  );
}
