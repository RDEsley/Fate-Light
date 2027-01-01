"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { workspaceResetPhrase } from "@/features/account/lifecycle";
import { isValidTaxId, normalizePostalCode, normalizeTaxId } from "@/features/clients/fiscal";
import { toStateCode, workspaceFieldErrors } from "@/features/workspace/address";
import { rejectSubmission, type ActionState } from "@/lib/forms/action-state";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const optionalText = (minimum: number, maximum: number) =>
  z.string().trim().min(minimum).max(maximum).optional().or(z.literal(""));

const workspaceSchema = z.object({
  addressCity: optionalText(2, 100),
  addressDistrict: optionalText(2, 100),
  addressLine1: optionalText(2, 160),
  addressLine2: optionalText(1, 160),
  addressRegion: optionalText(2, 100),
  countryCode: z.literal("BR"),
  dateFormat: z.literal("DD/MM/YYYY"),
  legalName: z.string().trim().min(2).max(160),
  postalCode: optionalText(3, 20),
  taxId: z.string().trim().max(24).optional().or(z.literal("")),
  timezone: z.string().trim().min(1).max(64),
  tradeName: optionalText(2, 160),
  workspaceName: z.string().trim().min(2).max(120),
});

export async function updateWorkspaceConfiguration(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = workspaceSchema.safeParse({
    addressCity: formData.get("addressCity"),
    addressDistrict: formData.get("addressDistrict"),
    addressLine1: formData.get("addressLine1"),
    addressLine2: formData.get("addressLine2"),
    addressRegion: formData.get("addressRegion"),
    countryCode: formData.get("countryCode"),
    dateFormat: formData.get("dateFormat"),
    legalName: formData.get("legalName"),
    postalCode: formData.get("postalCode"),
    taxId: formData.get("taxId"),
    timezone: formData.get("timezone"),
    tradeName: formData.get("tradeName"),
    workspaceName: formData.get("workspaceName"),
  });

  if (!parsed.success) {
    return rejectSubmission(formData, "Revise os dados e preferências da empresa.");
  }

  // Mesma regra dos clientes: só a pontuação sai, e os dígitos verificadores são conferidos.
  const normalizedTaxId = normalizeTaxId(parsed.data.taxId ?? "");
  if (normalizedTaxId && !isValidTaxId(normalizedTaxId)) {
    return rejectSubmission(formData, "Informe um CPF ou CNPJ válido, com 11 ou 14 dígitos.", {
      taxId: "CPF ou CNPJ inválido. Confira os dígitos (11 para CPF, 14 para CNPJ).",
    });
  }

  const fieldErrors = workspaceFieldErrors((field) => String(formData.get(field) ?? ""));
  if (Object.keys(fieldErrors).length) {
    return rejectSubmission(formData, "Revise os campos marcados.", fieldErrors);
  }

  const supabase = await createServerSupabaseClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();

  if (claimsError || typeof claimsData?.claims?.sub !== "string") {
    return { status: "error", message: "Sua sessão expirou. Entre novamente." };
  }

  // O regime gerencial saiu da tela por não ter efeito em nenhum cálculo: o valor salvo é mantido.
  // A antecedência dos alertas é editada no Perfil, mas a RPC recebe tudo de uma vez. Ela é
  // lida do banco agora, e não de campos ocultos do formulário: uma aba aberta antes de mudar
  // o Perfil devolvia o valor antigo e desfazia a mudança sem aviso.
  const { workspaceId } = await requireWorkspaceContext();
  const { data: settings, error: settingsError } = await supabase
    .from("workspace_settings")
    .select("accounting_basis, default_alert_offsets")
    .eq("workspace_id", workspaceId)
    .single();
  if (settingsError || !settings) {
    return rejectSubmission(formData, "Não foi possível atualizar a empresa.");
  }

  const { error } = await supabase.rpc("update_current_workspace_configuration", {
    p_accounting_basis: settings.accounting_basis,
    p_address_city: parsed.data.addressCity ?? "",
    p_address_district: parsed.data.addressDistrict ?? "",
    p_address_line1: parsed.data.addressLine1 ?? "",
    p_address_line2: parsed.data.addressLine2 ?? "",
    p_address_region: toStateCode(parsed.data.addressRegion) ?? "",
    p_country_code: parsed.data.countryCode,
    p_date_format: parsed.data.dateFormat,
    p_default_alert_offsets: settings.default_alert_offsets,
    p_legal_name: parsed.data.legalName,
    p_postal_code: normalizePostalCode(parsed.data.postalCode ?? "") ?? "",
    p_tax_id: normalizedTaxId,
    p_timezone: parsed.data.timezone,
    p_trade_name: parsed.data.tradeName ?? "",
    p_workspace_name: parsed.data.workspaceName,
  });

  if (error) {
    return rejectSubmission(formData, "Não foi possível atualizar a empresa.");
  }

  revalidatePath("/configuracoes/empresa");
  return { status: "success", message: "Configurações da empresa atualizadas." };
}

export async function resetWorkspaceOperationalData(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const confirmation = z
    .literal(workspaceResetPhrase)
    .safeParse(String(formData.get("confirmation") ?? "").trim());
  if (!confirmation.success) {
    return {
      status: "error",
      message: `Digite ${workspaceResetPhrase} para confirmar a limpeza.`,
    };
  }
  const { supabase } = await requireWorkspaceContext();
  const { data: objectPaths, error } = await supabase.rpc(
    "reset_current_workspace_operational_data_with_documents",
    { p_confirmation: confirmation.data },
  );
  if (error) {
    return { status: "error", message: "Não foi possível excluir os dados operacionais." };
  }
  let storageWarning = false;
  if (objectPaths?.length) {
    const { error: storageError } = await supabase.storage
      .from("workspace-documents")
      .remove(objectPaths);
    storageWarning = Boolean(storageError);
  }
  revalidatePath("/", "layout");
  return {
    status: "success",
    message: storageWarning
      ? "Dados excluídos. Alguns anexos privados aguardam limpeza técnica; sua conta foi preservada."
      : "Dados operacionais excluídos. Sua conta e configurações foram preservadas.",
  };
}
