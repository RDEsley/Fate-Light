"use server";

import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { contactChannelMessage, parseClientContactForm } from "@/features/clients/contacts";
import { databaseErrorMessage, formErrors } from "@/features/mvp/messages";
import { undoToken } from "@/features/undo/token";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { actionError, rejectSubmission, type ActionState } from "@/lib/forms/action-state";

const identifierSchema = z.string().uuid();

const contactLabels = { label: "Rótulo", name: "Nome do contato" };

function contactRedirect(clientId: string, status: string): never {
  redirect(`/clientes/${clientId}?status=${status}#contatos` as Route);
}

/** Valida o formulário e põe o aviso de "sem telefone e sem e-mail" no campo certo. */
function readContact(formData: FormData) {
  const values = parseClientContactForm(formData);
  if (values.success) return values;
  const { fieldErrors, message } = formErrors(values.error, contactLabels);
  if (values.error.issues.some((issue) => issue.message === contactChannelMessage)) {
    fieldErrors.phone = contactChannelMessage;
  }
  return { rejection: rejectSubmission(formData, message, fieldErrors), success: false as const };
}

export async function createClientContact(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  if (!clientId.success) return actionError("Cliente não identificado. Recarregue a página.");
  const values = readContact(formData);
  if (!values.success) return values.rejection;

  const { supabase, workspaceId } = await requireWorkspaceContext();
  // A FK composta (workspace_id, client_id) recusa cliente de outro workspace; o workspace
  // vem da sessão, nunca do formulário.
  const { error } = await supabase.from("client_contacts").insert({
    ...values.data,
    client_id: clientId.data,
    workspace_id: workspaceId,
  });
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));

  revalidatePath(`/clientes/${clientId.data}`);
  contactRedirect(clientId.data, "contact-created");
}

export async function updateClientContact(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const contactId = identifierSchema.safeParse(formData.get("contactId"));
  if (!clientId.success || !contactId.success) {
    return actionError("Contato não identificado. Recarregue a página.");
  }
  const values = readContact(formData);
  if (!values.success) return values.rejection;

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("client_contacts")
    .update(values.data)
    .eq("id", contactId.data)
    .eq("client_id", clientId.data)
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .select("id")
    .single();
  if (error || !data) return rejectSubmission(formData, databaseErrorMessage(error));

  revalidatePath(`/clientes/${clientId.data}`);
  contactRedirect(clientId.data, "contact-updated");
}

/**
 * Remover da ficha arquiva: o contato some da tela, mas a trilha de auditoria continua
 * apontando para ele, como nos demais cadastros.
 */
export async function archiveClientContact(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const contactId = identifierSchema.safeParse(formData.get("contactId"));
  if (!clientId.success || !contactId.success) redirect("/clientes?status=contact-error");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("client_contacts")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", contactId.data)
    .eq("client_id", clientId.data)
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .select("id")
    .single();
  if (error || !data) contactRedirect(clientId.data, "contact-error");
  revalidatePath(`/clientes/${clientId.data}`);
  redirect(
    `/clientes/${clientId.data}?status=contact-archived&undo=${undoToken("contact", contactId.data)}#contatos` as Route,
  );
}
