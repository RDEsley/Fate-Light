"use server";

import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { duplicateMessage, findPossibleDuplicates } from "@/features/clients/duplicates";
import { parseNewClientEntities } from "@/features/clients/entity-schemas";
import {
  notesReminderField,
  notesReminderRow,
  parseNotesReminder,
  type NotesReminder,
} from "@/features/clients/notes-reminder";
import {
  parseClientForm,
  parsePriorRevenue,
  validateClientLinks,
} from "@/features/clients/schemas";
import { clientStatusValues } from "@/features/clients/status";
import { isoDateInTimeZone } from "@/features/mvp/format";
import { formErrors } from "@/features/mvp/messages";
import { rejectSubmission, type ActionState } from "@/lib/forms/action-state";
import { undoToken } from "@/features/undo/token";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

/** "Nome" aqui é o do cliente. */
const clientLabels = {
  addressCity: "Cidade",
  addressDistrict: "Bairro",
  addressLine1: "Logradouro e número",
  addressLine2: "Complemento",
  addressPostalCode: "CEP",
  addressRegion: "UF",
  details: "Descrição e acordos",
  name: "Nome do cliente",
  notes: "Observações de atenção",
  responsibleName: "Responsável",
  taxId: "CPF ou CNPJ",
};
const priorRevenueLabels = {
  priorRevenue: "Total já recebido",
  priorRevenueDate: "Data de referência",
};

const identifierSchema = z.string().uuid();
const clientStatusSchema = z.enum(clientStatusValues);

function statusRedirect(path: string, status: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}status=${status}` as Route);
}

/**
 * Registra em uma única cobrança quitada tudo o que o cliente já pagou antes do sistema.
 * Devolve o que aconteceu porque a falha aqui precisa chegar ao usuário: o cadastro do
 * cliente já foi gravado, então engolir o erro deixava o valor sumir sem nenhum aviso.
 */
async function recordPriorRevenue(
  supabase: Awaited<ReturnType<typeof requireWorkspaceContext>>["supabase"],
  workspaceId: string,
  clientId: string,
  prior: {
    priorRevenue: number;
    priorRevenueDate: string;
    priorRevenueLabel?: string;
  } | null,
): Promise<"failed" | "recorded" | "skipped"> {
  if (!prior) return "skipped";
  const { error } = await supabase.from("charges").insert({
    client_id: clientId,
    company_revenue: prior.priorRevenue,
    description: prior.priorRevenueLabel ?? "Histórico anterior ao sistema",
    due_date: prior.priorRevenueDate,
    notes: "Valor consolidado informado no cadastro do cliente.",
    paid_at: new Date(`${prior.priorRevenueDate}T12:00:00.000Z`).toISOString(),
    payment_method: "Histórico",
    status: "paid",
    workspace_id: workspaceId,
  });
  if (error) return "failed";
  // A cobrança quitada nasce aqui, então as telas que a exibem precisam ser revalidadas
  // junto — sem isto ela só aparecia em cobranças e histórico na revalidação seguinte.
  revalidatePath("/cobrancas");
  revalidatePath("/historico");
  return "recorded";
}

/**
 * Cria o lembrete pedido ao lado das observações. Como o resto dos complementos, falhar
 * aqui não desfaz o cliente já salvo: vira aviso na ficha.
 */
async function recordNotesReminder(
  supabase: Awaited<ReturnType<typeof requireWorkspaceContext>>["supabase"],
  workspaceId: string,
  client: { id: string; name: string },
  reminder: NotesReminder | null,
): Promise<"failed" | "recorded" | "skipped"> {
  if (!reminder) return "skipped";
  const { error } = await supabase
    .from("manual_alerts")
    .insert(notesReminderRow(reminder, client, workspaceId));
  if (error) return "failed";
  revalidatePath("/alertas");
  return "recorded";
}

/** Status final quando o cadastro deu certo: cita o lembrete criado ou o que falhou nele. */
function withReminderStatus(status: "created" | "updated", reminder: string) {
  if (reminder === "failed") return "notes-reminder-error";
  return reminder === "recorded" ? `${status}-with-reminder` : status;
}

/** Link pela metade ou inválido volta marcado, em vez de sumir calado ao salvar. */
function rejectInvalidLinks(formData: FormData): ActionState | null {
  const linkErrors = validateClientLinks(formData);
  if (!Object.keys(linkErrors).length) return null;
  return rejectSubmission(formData, "Revise os links do cliente.", linkErrors);
}

/** O banco recusa pagamento no futuro; aqui o erro volta no campo, antes de criar o cliente. */
function futurePriorRevenue(
  formData: FormData,
  prior: { priorRevenueDate: string } | null | undefined,
  today: string,
): ActionState | null {
  if (!prior || prior.priorRevenueDate <= today) return null;
  const message = "A data de referência não pode estar no futuro.";
  return rejectSubmission(formData, message, { priorRevenueDate: message });
}

export async function createClient(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = parseClientForm(formData);
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, clientLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const invalidLinks = rejectInvalidLinks(formData);
  if (invalidLinks) return invalidLinks;
  const entities = parseNewClientEntities(formData);
  if (!entities.success) {
    return rejectSubmission(formData, "Revise as empresas e marcas.", entities.fieldErrors);
  }
  const prior = parsePriorRevenue(formData);
  if (!prior.success) {
    const { fieldErrors, message } = formErrors(prior.error, priorRevenueLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  const futurePrior = futurePriorRevenue(
    formData,
    prior.data,
    isoDateInTimeZone(workspaceTimezone),
  );
  if (futurePrior) return futurePrior;
  const reminder = parseNotesReminder(
    formData,
    values.data.notes,
    isoDateInTimeZone(workspaceTimezone),
  );
  if (!reminder.success) {
    return rejectSubmission(formData, reminder.error, { [notesReminderField]: reminder.error });
  }
  if (formData.get("allowDuplicate") !== "on") {
    const duplicates = await findPossibleDuplicates(supabase, workspaceId, {
      email: values.data.email,
      names: [
        values.data.name,
        values.data.trade_name ?? "",
        ...entities.data.map((entity) => entity.display_name),
      ],
      phone: values.data.phone,
      taxId: values.data.tax_id,
      website: values.data.website,
    });
    if (duplicates.length) {
      return { ...rejectSubmission(formData, duplicateMessage(duplicates)), duplicates };
    }
  }
  const { data, error } = await supabase
    .from("clients")
    .insert({ ...values.data, workspace_id: workspaceId })
    .select("id")
    .single();
  if (error || !data) {
    return rejectSubmission(formData, "Não foi possível salvar o cliente. Tente de novo.");
  }
  // O cliente já existe a partir daqui: falha nos complementos vira aviso na ficha, não
  // recusa do formulário — reenviar criaria um segundo cliente com o mesmo nome.
  let entitiesFailed = false;
  if (entities.data.length) {
    const { error: entitiesError } = await supabase.from("client_entities").insert(
      entities.data.map((entity) => ({
        ...entity,
        client_id: data.id,
        workspace_id: workspaceId,
      })),
    );
    entitiesFailed = Boolean(entitiesError);
  }
  const priorResult = await recordPriorRevenue(supabase, workspaceId, data.id, prior.data);
  const reminderResult = await recordNotesReminder(
    supabase,
    workspaceId,
    { id: data.id, name: values.data.name },
    reminder.data,
  );
  revalidatePath("/clientes");
  revalidatePath("/dashboard");
  // Os dois complementos podem falhar juntos; o aviso precisa citar os dois.
  const priorFailed = priorResult === "failed";
  statusRedirect(
    `/clientes/${data.id}`,
    entitiesFailed && priorFailed
      ? "entities-prior-revenue-error"
      : entitiesFailed
        ? "entities-error"
        : priorFailed
          ? "prior-revenue-error"
          : withReminderStatus("created", reminderResult),
  );
}

export async function updateClient(_state: ActionState, formData: FormData): Promise<ActionState> {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  if (!clientId.success) statusRedirect("/clientes", "error");
  const values = parseClientForm(formData);
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, clientLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const invalidLinks = rejectInvalidLinks(formData);
  if (invalidLinks) return invalidLinks;
  const prior = parsePriorRevenue(formData);
  if (!prior.success) {
    const { fieldErrors, message } = formErrors(prior.error, priorRevenueLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  const futurePrior = futurePriorRevenue(
    formData,
    prior.data,
    isoDateInTimeZone(workspaceTimezone),
  );
  if (futurePrior) return futurePrior;
  const reminder = parseNotesReminder(
    formData,
    values.data.notes,
    isoDateInTimeZone(workspaceTimezone),
  );
  if (!reminder.success) {
    return rejectSubmission(formData, reminder.error, { [notesReminderField]: reminder.error });
  }
  const { data, error } = await supabase
    .from("clients")
    .update(values.data)
    .eq("id", clientId.data)
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .select("id")
    .single();
  if (error || !data) {
    return rejectSubmission(formData, "Não foi possível salvar o cliente. Tente de novo.");
  }
  const priorResult = await recordPriorRevenue(supabase, workspaceId, clientId.data, prior.data);
  const reminderResult = await recordNotesReminder(
    supabase,
    workspaceId,
    { id: clientId.data, name: values.data.name },
    reminder.data,
  );
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${clientId.data}`);
  revalidatePath("/dashboard");
  statusRedirect(
    `/clientes/${clientId.data}`,
    priorResult === "failed"
      ? "prior-revenue-error"
      : withReminderStatus("updated", reminderResult),
  );
}

/**
 * Corrige um lançamento de "histórico anterior ao sistema" já gravado, em vez de criar
 * outro — reabrir o formulário e preencher de novo duplicava o valor (ADR-0017).
 */
export async function updatePriorRevenueEntry(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const chargeId = identifierSchema.safeParse(formData.get("id"));
  if (!clientId.success || !chargeId.success) statusRedirect("/clientes", "error");
  const prior = parsePriorRevenue(formData);
  const path = `/clientes/${clientId.data}/editar`;
  if (!prior.success || !prior.data) statusRedirect(path, "invalid");
  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  if (prior.data.priorRevenueDate > isoDateInTimeZone(workspaceTimezone)) {
    statusRedirect(path, "invalid");
  }
  const { data, error } = await supabase
    .from("charges")
    .update({
      company_revenue: prior.data.priorRevenue,
      due_date: prior.data.priorRevenueDate,
      paid_at: new Date(`${prior.data.priorRevenueDate}T12:00:00.000Z`).toISOString(),
    })
    .eq("id", chargeId.data)
    .eq("client_id", clientId.data)
    .eq("workspace_id", workspaceId)
    .eq("payment_method", "Histórico")
    .is("client_service_id", null)
    .select("id")
    .single();
  if (error || !data) statusRedirect(path, "error");
  revalidatePath(`/clientes/${clientId.data}`);
  revalidatePath(path);
  revalidatePath("/cobrancas");
  revalidatePath("/historico");
  revalidatePath("/dashboard");
  statusRedirect(path, "prior-revenue-updated");
}

/**
 * Exclui um lançamento de histórico anterior digitado errado. `delete_workspace_record`
 * só libera essa exclusão para o marcador exato gravado por `recordPriorRevenue`
 * (ADR-0017) — qualquer outra cobrança paga continua bloqueada.
 */
export async function deletePriorRevenueEntry(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const chargeId = identifierSchema.safeParse(formData.get("id"));
  if (!clientId.success || !chargeId.success) statusRedirect("/clientes", "delete-error");
  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("delete_workspace_record", {
    p_record_id: chargeId.data,
    p_record_type: "charge",
  });
  const path = `/clientes/${clientId.data}/editar`;
  if (error || data === "not_found") statusRedirect(path, "delete-error");
  if (data === "blocked") statusRedirect(path, "delete-blocked");
  revalidatePath(`/clientes/${clientId.data}`);
  revalidatePath(path);
  revalidatePath("/cobrancas");
  revalidatePath("/historico");
  revalidatePath("/dashboard");
  statusRedirect(path, "prior-revenue-deleted");
}

function resolveClientStatusReturnTo(raw: FormDataEntryValue | null, clientId: string): string {
  const value = String(raw ?? "").trim();
  // Só a lista de clientes (com query string opcional) ou a própria ficha.
  if (value === "/clientes" || value.startsWith("/clientes?")) return value;
  if (value === `/clientes/${clientId}`) return value;
  return `/clientes/${clientId}`;
}

export async function setClientStatus(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const status = clientStatusSchema.safeParse(formData.get("clientStatus"));
  if (!clientId.success || !status.success) statusRedirect("/clientes", "error");
  const returnTo = resolveClientStatusReturnTo(formData.get("returnTo"), clientId.data);
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: before } = await supabase
    .from("clients")
    .select("commercial_status")
    .eq("id", clientId.data)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const { data, error } = await supabase
    .from("clients")
    .update({ commercial_status: status.data })
    .eq("id", clientId.data)
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .select("id")
    .single();
  if (error || !data)
    statusRedirect(returnTo.startsWith("/clientes?") ? "/clientes" : returnTo, "error");
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${clientId.data}`);
  revalidatePath("/dashboard");
  // Inativar é reversível: o aviso ganha "Desfazer", que devolve o status de antes.
  const previous = clientStatusValues.find((value) => value === before?.commercial_status);
  if (status.data === "inactive" && previous && previous !== "inactive") {
    const separator = returnTo.includes("?") ? "&" : "?";
    statusRedirect(
      `${returnTo}${separator}undo=${undoToken("client-status", clientId.data, previous)}`,
      "status-updated",
    );
  }
  statusRedirect(returnTo, "status-updated");
}

/**
 * Arquivar tira o cliente da operação diária preservando todo o histórico. É a saída
 * recomendada quando a exclusão está bloqueada por cobranças, serviços ou domínios.
 */
export async function archiveClient(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  if (!clientId.success) statusRedirect("/clientes", "error");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  // O status de antes vai no token do aviso: "Desfazer" devolve o cliente como estava.
  const { data: before } = await supabase
    .from("clients")
    .select("commercial_status")
    .eq("id", clientId.data)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const { data, error } = await supabase
    .from("clients")
    .update({ archived_at: new Date().toISOString(), commercial_status: "archived" })
    .eq("id", clientId.data)
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .select("id")
    .single();
  if (error || !data) statusRedirect(`/clientes/${clientId.data}`, "error");
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${clientId.data}`);
  revalidatePath("/dashboard");
  const previous = clientStatusValues.find((status) => status === before?.commercial_status);
  statusRedirect(
    `/clientes?state=archived&undo=${undoToken("client", clientId.data, previous)}`,
    "archived",
  );
}

export async function restoreClient(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  if (!clientId.success) statusRedirect("/clientes", "error");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("clients")
    .update({ archived_at: null, commercial_status: "inactive" })
    .eq("id", clientId.data)
    .eq("workspace_id", workspaceId)
    .not("archived_at", "is", null)
    .select("id")
    .single();
  if (error || !data) statusRedirect("/clientes?state=archived", "error");
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${clientId.data}`);
  revalidatePath("/dashboard");
  statusRedirect(`/clientes/${clientId.data}`, "restored");
}

export async function deleteClient(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  if (!clientId.success) statusRedirect("/clientes", "delete-error");
  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("delete_client_record", {
    p_client_id: clientId.data,
  });
  if (error || data === "not_found") statusRedirect(`/clientes/${clientId.data}`, "delete-error");
  if (data === "blocked") statusRedirect(`/clientes/${clientId.data}`, "delete-blocked");
  revalidatePath("/clientes");
  revalidatePath("/dashboard");
  statusRedirect("/clientes", "deleted");
}
