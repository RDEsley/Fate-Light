import Link from "next/link";

import { FormPanel } from "@/components/ui/form-panel";
import { formatWhatsAppPhone, normalizeWhatsAppPhone } from "@/features/whatsapp/phone";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { WhatsAppPreferenceForm } from "./whatsapp-preference-form";

/** Bloco da ficha que liga os lembretes de cobrança deste cliente (ADR-0024). */
export async function ClientWhatsAppCard({
  clientId,
  clientName,
  clientPhone,
}: {
  clientId: string;
  clientName: string;
  clientPhone: string | null;
}) {
  const { guest, supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: preference }, { data: settings }] = await Promise.all([
    supabase
      .from("client_whatsapp_preferences")
      .select("enabled, phone, contact_name")
      .eq("workspace_id", workspaceId)
      .eq("client_id", clientId)
      .maybeSingle(),
    supabase
      .from("whatsapp_reminder_settings")
      .select("enabled")
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
  ]);

  // Recurso avançado: some da ficha de quem nunca o configurou. Uma ativação já feita no cliente
  // continua à vista para poder ser desligada.
  if (!settings && !preference?.enabled) return null;

  const registeredPhone = normalizeWhatsAppPhone(clientPhone);

  return (
    // Configuração avançada: recolhida e no fim da ficha, junto das opções avançadas do cliente.
    <FormPanel
      className="mt-4"
      description={
        preference?.enabled
          ? "Ativado para este cliente · avançado"
          : "Avise as cobranças pendentes pelo WhatsApp · avançado"
      }
      icon="phone"
      id="whatsapp"
      title="Lembretes pelo WhatsApp"
    >
      <p className="text-muted mb-4 text-sm">
        {settings?.enabled
          ? "Cobranças pendentes deste cliente são avisadas no WhatsApp. Serviço, valor total e vencimento vêm das cobranças; vários serviços no mesmo dia viram uma só mensagem."
          : "A automação está desligada para a empresa. Ative em Configurações > WhatsApp."}
      </p>
      {settings?.enabled ? null : (
        <p className="mb-4">
          <Link className="button button--secondary button--small" href="/configuracoes/whatsapp">
            Configurar lembretes
          </Link>
        </p>
      )}
      <WhatsAppPreferenceForm
        clientId={clientId}
        defaultContactName={preference?.contact_name ?? ""}
        defaultEnabled={preference?.enabled ?? false}
        defaultPhone={preference?.phone ?? ""}
        placeholderName={clientName}
        readOnly={guest}
        registeredPhone={registeredPhone ? formatWhatsAppPhone(registeredPhone) : null}
      />
    </FormPanel>
  );
}
