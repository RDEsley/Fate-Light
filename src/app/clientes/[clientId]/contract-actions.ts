"use server";

import { randomUUID } from "node:crypto";

import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  contractPeriodMessage,
  contractReminder,
  parseClientContractForm,
} from "@/features/clients/contracts";
import { inspectFiscalDocument } from "@/features/documents/fiscal-document";
import { isoDateInTimeZone } from "@/features/mvp/format";
import { databaseErrorMessage, formErrors } from "@/features/mvp/messages";
import { undoToken } from "@/features/undo/token";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { actionError, rejectSubmission, type ActionState } from "@/lib/forms/action-state";

const identifierSchema = z.string().uuid();
const bucketName = "workspace-documents";

const contractLabels = {
  endsOn: "Fim do contrato",
  minimumTerm: "Prazo mínimo",
  notes: "Observações",
  startsOn: "Início do contrato",
  terminationFee: "Multa por rescisão",
  title: "Nome do contrato",
};

type Context = Awaited<ReturnType<typeof requireWorkspaceContext>>;
type ContractValues = Extract<
  ReturnType<typeof parseClientContractForm>,
  { success: true }
>["data"];

function contractRedirect(clientId: string, status: string): never {
  redirect(`/clientes/${clientId}?status=${status}#contratos` as Route);
}

function revalidateContractSurfaces(clientId: string) {
  revalidatePath(`/clientes/${clientId}`);
  revalidatePath("/alertas");
  revalidatePath("/dashboard");
}

function readContract(formData: FormData) {
  const values = parseClientContractForm(formData);
  if (values.success) return values;
  const { fieldErrors, message } = formErrors(values.error, contractLabels);
  if (values.error.issues.some((issue) => issue.message === contractPeriodMessage)) {
    fieldErrors.endsOn = contractPeriodMessage;
  }
  return { rejection: rejectSubmission(formData, message, fieldErrors), success: false as const };
}

/** Arquivo opcional do formulário: `null` quando não veio, código de erro quando é inválido. */
async function readDocument(formData: FormData) {
  const file = formData.get("document");
  if (!(file instanceof File) || file.size === 0) return { file: null, ok: true as const };
  const inspection = await inspectFiscalDocument(file);
  if (!inspection.ok) {
    return {
      message:
        inspection.code === "size"
          ? "O anexo ultrapassa o limite de 4 MB."
          : "Escolha um anexo em PDF, JPEG, PNG ou WebP.",
      ok: false as const,
    };
  }
  return { extension: inspection.extension, file, ok: true as const };
}

/**
 * Guarda o anexo no bucket privado e aponta o contrato para ele. Se o vínculo falha, o
 * arquivo novo sai; se dá certo, o anterior sai. Nome fixo: nada do nome original.
 */
async function attachDocument(
  context: Context,
  contractId: string,
  document: { extension: string; file: File },
  previousPath: string | null,
) {
  const objectPath = `${context.workspaceId}/contracts/${contractId}/${randomUUID()}/contrato.${document.extension}`;
  const bucket = context.supabase.storage.from(bucketName);
  const bytes = Buffer.from(await document.file.arrayBuffer());
  const { error: uploadError } = await bucket.upload(objectPath, bytes, {
    cacheControl: "3600",
    contentType: document.file.type,
    upsert: false,
  });
  if (uploadError) return false;
  const { error } = await context.supabase
    .from("client_contracts")
    .update({
      document_mime: document.file.type,
      document_path: objectPath,
      document_size: document.file.size,
    })
    .eq("id", contractId)
    .eq("workspace_id", context.workspaceId);
  if (error) {
    await bucket.remove([objectPath]);
    return false;
  }
  if (previousPath) await bucket.remove([previousPath]);
  return true;
}

/** Contrato sem data de fim ou arquivado não tem o que lembrar: o lembrete aberto sai de Alertas. */
async function resolveReminder(
  context: Pick<Context, "supabase" | "workspaceId">,
  reminderAlertId: string | null,
) {
  if (!reminderAlertId) return true;
  const { error } = await context.supabase
    .from("manual_alerts")
    .update({ resolved_at: new Date().toISOString(), state: "resolved" })
    .eq("id", reminderAlertId)
    .eq("workspace_id", context.workspaceId)
    .eq("state", "open");
  return !error;
}

/**
 * Mantém um único lembrete por contrato: o aberto acompanha a data nova; sem lembrete aberto,
 * nasce outro. Sem data de fim, o aberto é resolvido e nada é criado.
 */
async function syncReminder(
  context: Context,
  contract: { id: string; reminder_alert_id: string | null } & ContractValues,
  client: { id: string; name: string },
) {
  if (!contract.ends_on) return resolveReminder(context, contract.reminder_alert_id);
  const reminder = contractReminder(
    { auto_renews: contract.auto_renews, ends_on: contract.ends_on, title: contract.title },
    client.name,
    isoDateInTimeZone(context.workspaceTimezone),
  );
  if (contract.reminder_alert_id) {
    const { data } = await context.supabase
      .from("manual_alerts")
      .update({ ...reminder, recurrence_anchor_on: reminder.due_on })
      .eq("id", contract.reminder_alert_id)
      .eq("workspace_id", context.workspaceId)
      .eq("state", "open")
      .select("id");
    if (data?.length) return true;
  }
  const { data: alert, error } = await context.supabase
    .from("manual_alerts")
    .insert({
      ...reminder,
      client_id: client.id,
      recurrence: "none",
      recurrence_anchor_on: reminder.due_on,
      severity: "warning",
      workspace_id: context.workspaceId,
    })
    .select("id")
    .single();
  if (error || !alert) return false;
  const { error: linkError } = await context.supabase
    .from("client_contracts")
    .update({ reminder_alert_id: alert.id })
    .eq("id", contract.id)
    .eq("workspace_id", context.workspaceId);
  return !linkError;
}

async function loadClient(context: Context, clientId: string) {
  const { data } = await context.supabase
    .from("clients")
    .select("id, name")
    .eq("id", clientId)
    .eq("workspace_id", context.workspaceId)
    .maybeSingle();
  return data;
}

export async function createClientContract(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  if (!clientId.success) return actionError("Cliente não identificado. Recarregue a página.");
  const values = readContract(formData);
  if (!values.success) return values.rejection;
  const document = await readDocument(formData);
  if (!document.ok) {
    return rejectSubmission(formData, document.message, { document: document.message });
  }

  const context = await requireWorkspaceContext();
  const client = await loadClient(context, clientId.data);
  if (!client) return actionError("Cliente não encontrado. Recarregue a página.");
  const { data: contract, error } = await context.supabase
    .from("client_contracts")
    .insert({ ...values.data, client_id: client.id, workspace_id: context.workspaceId })
    .select("id")
    .single();
  if (error || !contract) return rejectSubmission(formData, databaseErrorMessage(error));

  // O contrato já existe: falha no anexo ou no lembrete vira aviso, não recusa do formulário.
  const attached = document.file
    ? await attachDocument(context, contract.id, document, null)
    : true;
  const reminded = await syncReminder(
    context,
    { ...values.data, id: contract.id, reminder_alert_id: null },
    client,
  );
  revalidateContractSurfaces(client.id);
  contractRedirect(
    client.id,
    !attached
      ? "contract-document-error"
      : !reminded
        ? "contract-reminder-error"
        : "contract-created",
  );
}

export async function updateClientContract(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const contractId = identifierSchema.safeParse(formData.get("contractId"));
  if (!clientId.success || !contractId.success) {
    return actionError("Contrato não identificado. Recarregue a página.");
  }
  const values = readContract(formData);
  if (!values.success) return values.rejection;
  const document = await readDocument(formData);
  if (!document.ok) {
    return rejectSubmission(formData, document.message, { document: document.message });
  }

  const context = await requireWorkspaceContext();
  const client = await loadClient(context, clientId.data);
  if (!client) return actionError("Cliente não encontrado. Recarregue a página.");
  const { data: contract, error } = await context.supabase
    .from("client_contracts")
    .update(values.data)
    .eq("id", contractId.data)
    .eq("client_id", client.id)
    .eq("workspace_id", context.workspaceId)
    .is("archived_at", null)
    .select("id, reminder_alert_id, document_path")
    .single();
  if (error || !contract) return rejectSubmission(formData, databaseErrorMessage(error));

  const attached = document.file
    ? await attachDocument(context, contract.id, document, contract.document_path)
    : true;
  const reminded = await syncReminder(
    context,
    { ...values.data, id: contract.id, reminder_alert_id: contract.reminder_alert_id },
    client,
  );
  revalidateContractSurfaces(client.id);
  contractRedirect(
    client.id,
    !attached
      ? "contract-document-error"
      : !reminded
        ? "contract-reminder-error"
        : "contract-updated",
  );
}

/** Arquivar guarda o contrato e o anexo no histórico; ele só sai da lista da ficha. */
export async function archiveClientContract(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const contractId = identifierSchema.safeParse(formData.get("contractId"));
  if (!clientId.success || !contractId.success) redirect("/clientes?status=contract-error");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("client_contracts")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", contractId.data)
    .eq("client_id", clientId.data)
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .select("id, reminder_alert_id")
    .single();
  if (error || !data) contractRedirect(clientId.data, "contract-error");
  await resolveReminder({ supabase, workspaceId }, data.reminder_alert_id);
  revalidatePath("/alertas");
  revalidatePath(`/clientes/${clientId.data}`);
  redirect(
    `/clientes/${clientId.data}?status=contract-archived&undo=${undoToken("contract", contractId.data)}#contratos` as Route,
  );
}

/** Link assinado de 5 minutos, gerado na hora e nunca guardado. */
export async function downloadContractDocument(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const contractId = identifierSchema.safeParse(formData.get("contractId"));
  if (!clientId.success || !contractId.success) redirect("/clientes?status=contract-error");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: contract } = await supabase
    .from("client_contracts")
    .select("document_path")
    .eq("id", contractId.data)
    .eq("client_id", clientId.data)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!contract?.document_path) contractRedirect(clientId.data, "contract-document-missing");
  const { data, error } = await supabase.storage
    .from(bucketName)
    .createSignedUrl(contract.document_path, 300, { download: true });
  if (error || !data?.signedUrl) contractRedirect(clientId.data, "contract-document-missing");
  redirect(data.signedUrl as Route);
}
