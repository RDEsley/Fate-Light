"use server";

import { revalidatePath } from "next/cache";

import {
  parseWhatsAppSettingsForm,
  whatsappSettingsFieldMessages,
} from "@/features/whatsapp/schemas";
import { inspectAvatar } from "@/features/profile/avatar";
import { messageImageBucket, messageImageObjectPath } from "@/features/whatsapp/message-image";
import { rejectSubmission, type ActionState } from "@/lib/forms/action-state";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

const guestMessage = "No modo visitante as configurações são somente leitura.";

export async function updateWhatsAppSettings(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = parseWhatsAppSettingsForm(formData);
  if (!parsed.success) {
    const fieldErrors = Object.fromEntries(
      parsed.error.issues.map((issue) => {
        const field = String(issue.path[0] ?? "");
        return [field, whatsappSettingsFieldMessages[field] ?? "Revise este campo."];
      }),
    );
    return rejectSubmission(formData, "Revise a configuração do WhatsApp.", fieldErrors);
  }

  const context = await requireWorkspaceContext();
  if (context.guest) return rejectSubmission(formData, guestMessage);
  const { supabase, workspaceId } = context;
  const input = parsed.data;

  if (input.removeToken || input.accessToken) {
    const { error } = await supabase.rpc("set_whatsapp_access_token", {
      p_token: input.removeToken ? "" : input.accessToken,
    });
    if (error) return rejectSubmission(formData, "Não foi possível salvar o token da Meta.");
  }

  if (input.enabled) {
    const { data: hasToken } = await supabase.rpc("has_whatsapp_access_token");
    const missing: Record<string, string> = {};
    if (!input.phoneNumberId) missing.phoneNumberId = "Obrigatório para ligar os lembretes.";
    if (!input.templateDue) missing.templateDue = "Obrigatório para ligar os lembretes.";
    if (!hasToken) missing.accessToken = "Salve o token da Meta para ligar os lembretes.";
    if (Object.keys(missing).length > 0) {
      return rejectSubmission(
        formData,
        "Para ligar os lembretes, preencha número, template e token.",
        missing,
      );
    }
  }

  // Template de antes/depois só vale com dias configurados, e vice-versa.
  const values = {
    days_after: input.templateOverdue ? input.daysAfter : 0,
    days_before: input.templateBefore ? input.daysBefore : 0,
    enabled: input.enabled,
    header_image_url: input.headerImageUrl,
    message_footer: input.messageFooter,
    message_image: input.messageImage,
    phone_number_id: input.phoneNumberId,
    pix_key: input.pixKey,
    support_contact: input.supportContact,
    template_before: input.daysBefore > 0 ? input.templateBefore : null,
    template_due: input.templateDue,
    template_language: input.templateLanguage,
    template_overdue: input.daysAfter > 0 ? input.templateOverdue : null,
  };

  // `*` e não a lista de colunas: a leitura funciona antes e depois da migration da imagem.
  const { data: existing } = await supabase
    .from("whatsapp_reminder_settings")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  // Imagem própria: um arquivo novo substitui o anterior; sem arquivo, vale o já enviado.
  const imageFile = formData.get("messageImageFile");
  const newImage = imageFile instanceof File && imageFile.size > 0 ? imageFile : null;
  if (input.messageImage === "custom") {
    if (newImage) {
      // Mesmas regras da foto de perfil: JPG, PNG ou WebP de até 2 MB, com assinatura conferida.
      const inspection = await inspectAvatar(newImage);
      if (!inspection.ok) {
        const message = whatsappSettingsFieldMessages.messageImageFile;
        return rejectSubmission(formData, message, { messageImageFile: message });
      }
      const { error: uploadError } = await supabase.storage
        .from(messageImageBucket)
        .upload(messageImageObjectPath(workspaceId), Buffer.from(await newImage.arrayBuffer()), {
          cacheControl: "60",
          contentType: newImage.type,
          upsert: true,
        });
      if (uploadError) {
        return rejectSubmission(formData, "Não foi possível enviar a imagem agora.", {
          messageImageFile: "Não foi possível enviar a imagem agora.",
        });
      }
    } else if (existing?.message_image !== "custom") {
      const message = "Escolha o arquivo da imagem para usar a sua.";
      return rejectSubmission(formData, message, { messageImageFile: message });
    }
  }

  // Sem upsert: o grant de update não inclui `workspace_id`, que nunca muda.
  const save = (row: Partial<typeof values>) =>
    existing
      ? supabase.from("whatsapp_reminder_settings").update(row).eq("workspace_id", workspaceId)
      : supabase.from("whatsapp_reminder_settings").insert({ ...row, workspace_id: workspaceId });
  let { error } = await save(values);
  // App publicado antes da migration do rodapé e da imagem: salva o resto em vez de recusar tudo.
  if (error && /message_(footer|image)/.test(error.message)) {
    ({ error } = await save({ ...values, message_footer: undefined, message_image: undefined }));
  }

  if (error) return rejectSubmission(formData, "Não foi possível salvar a configuração.");

  revalidatePath("/configuracoes/whatsapp");
  return {
    message: input.enabled ? "Lembretes pelo WhatsApp ligados." : "Configuração salva.",
    status: "success",
  };
}
