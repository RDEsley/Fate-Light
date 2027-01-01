"use server";

import type { Route } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";

import { inspectFiscalDocument } from "@/features/documents/fiscal-document";
import { databaseErrorMessage, formErrors } from "@/features/mvp/messages";
import { undoToken } from "@/features/undo/token";
import { actionError, rejectSubmission, type ActionState } from "@/lib/forms/action-state";
import {
  cancellationSchema,
  chargeEditSchema,
  chargeSchema,
  delayReasonSchema,
  domainSchema,
  expenseEditSchema,
  expensePaymentMethodSchema,
  expenseSchema,
  financialReturnToSchema,
  identifierSchema,
  optional,
  paidOnSchema,
  operationalDeletionSchema,
  paidFinancialDeletionSchema,
  paymentSchema,
  serviceStateSchema,
  settlementExtraSchema,
} from "@/features/mvp/schemas";
import { readCommissionTerms } from "@/features/mvp/commission";
import { isDefaultExpenseCategory } from "@/features/mvp/expense-categories";
import { parseRenewalYears } from "@/features/domains/domain-status";
import { isoDateInTimeZone } from "@/features/mvp/format";
import { centsToCanonical, persistedToCents } from "@/features/mvp/money";
import { readPaymentSource } from "@/features/mvp/payment-source";
import { addBillingPeriod } from "@/features/mvp/recurrence";
import { pathOnly, withSearch } from "@/lib/navigation/search-params";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { revalidateFinancialSurfaces } from "@/lib/cache/revalidate-financial-surfaces";
import { storeFiscalDocument } from "@/lib/documents/store-fiscal-document";
import { revalidatePath } from "next/cache";

function statusRedirect(path: string, status: string): never {
  redirect(withSearch(path, { status }) as Route);
}

/** Na própria lista, a linha afetada volta aberta e em destaque; na ficha, volta à ficha. */
function focusIn(returnTo: string, list: "/cobrancas" | "/despesas" | "/dominios", id: string) {
  return pathOnly(returnTo) === list ? withSearch(returnTo, { focus: id }) : returnTo;
}

/** Destino pós-mutação: a lista de origem com seus filtros ou a ficha do cliente. */
function resolveReturnTo(raw: FormDataEntryValue | null, fallback: string): string {
  const parsed = financialReturnToSchema.safeParse(String(raw ?? "").trim());
  return parsed.success ? parsed.data : fallback;
}

/**
 * Data do pagamento só vale até hoje no fuso do workspace. O banco repete a regra; aqui ela
 * vira mensagem antes da ida ao banco. Vazia significa "agora" e não é enviada.
 */
function acceptedPaidOn(paidOn: string, workspaceTimezone: string): string | null | undefined {
  if (!paidOn) return undefined;
  return paidOn <= isoDateInTimeZone(workspaceTimezone) ? paidOn : null;
}

function parsePaidDeleteResult(data: unknown): {
  objectPaths: string[];
  status: string;
} {
  if (!data || typeof data !== "object") return { objectPaths: [], status: "error" };
  const record = data as { object_paths?: unknown; status?: unknown };
  const status = typeof record.status === "string" ? record.status : "error";
  const paths = Array.isArray(record.object_paths)
    ? record.object_paths.filter((path): path is string => typeof path === "string")
    : [];
  return { objectPaths: paths, status };
}

/** "Descrição" muda de sentido conforme a tela; o resto dos rótulos é comum. */
const chargeLabels = { description: "Descrição da cobrança" };
const expenseLabels = { description: "Descrição da despesa", reimbursedBy: "Quem reembolsa" };

/** Campos de natureza e débito automático como chegam do formulário (ADR-0036). */
function readExpenseOwnership(formData: FormData) {
  return {
    autoPay: formData.get("autoPay") === "on",
    expenseScope: formData.get("expenseScope") ?? undefined,
    paidByCompany: formData.get("paidByCompany") === "on",
    reimbursedBy: formData.get("reimbursedBy") ?? undefined,
  };
}

/**
 * Diz se a despesa saiu da conta da empresa (ADR-0037), para a série inteira: é uma
 * característica da conta, não de um mês. Só vale para pessoal e repasse; custo da empresa
 * sempre sai da conta dela e não é tocado aqui.
 */
async function writePaidByCompany(
  supabase: Awaited<ReturnType<typeof requireWorkspaceContext>>["supabase"],
  workspaceId: string,
  expenseId: string,
  value: boolean,
) {
  const { data: expense } = await supabase
    .from("expenses")
    .select("id, recurrence_group_id")
    .eq("id", expenseId)
    .eq("workspace_id", workspaceId)
    .neq("expense_scope", "company")
    .maybeSingle();
  if (!expense) return false;
  let request = supabase
    .from("expenses")
    .update({ paid_by_company: value })
    .eq("workspace_id", workspaceId)
    .neq("expense_scope", "company")
    // Baixa que já respondeu de onde saiu o dinheiro (ADR-0041) fica como foi registrada: só
    // pendentes e pagas sem essa resposta seguem a marca da série.
    .or("status.eq.pending,and(company_paid_amount.is.null,outside_source.is.null)");
  request = expense.recurrence_group_id
    ? request.eq("recurrence_group_id", expense.recurrence_group_id)
    : request.eq("id", expense.id);
  const { error } = await request;
  return !error;
}

/**
 * Confirma que a empresa/marca escolhida pertence ao cliente e ao workspace da sessão.
 * A FK composta já barraria a gravação, mas o erro cru do banco não diz nada a quem
 * está preenchendo o formulário — e um id vindo de outra conta merece recusa explícita.
 */
async function resolveClientEntity(
  supabase: Awaited<ReturnType<typeof requireWorkspaceContext>>["supabase"],
  workspaceId: string,
  clientId: string | null,
  clientEntityId: string,
): Promise<{ id: string | null } | { id?: undefined }> {
  if (!clientEntityId) return { id: null };
  if (!clientId) return {};
  const { data } = await supabase
    .from("client_entities")
    .select("id")
    .eq("id", clientEntityId)
    .eq("client_id", clientId)
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .maybeSingle();
  return data ? { id: data.id } : {};
}

const futurePaymentMessage =
  "Pagamento registrado não pode ter data futura. Deixe pendente e dê baixa quando o dinheiro entrar.";

const foreignEntityMessage =
  "A empresa/marca escolhida não pertence a este cliente. Recarregue a página.";

function readDomainForm(formData: FormData) {
  return domainSchema.safeParse({
    autoRenew: formData.get("autoRenew") === "on",
    clientEntityId: formData.get("clientEntityId"),
    clientId: formData.get("clientId"),
    cost: formData.get("cost"),
    domain: formData.get("domain"),
    expiresOn: formData.get("expiresOn"),
    notes: formData.get("notes"),
    paymentResponsibility: formData.get("paymentResponsibility"),
    registrar: formData.get("registrar"),
  });
}

/** Campo textual de um resultado jsonb de RPC; qualquer outra forma vira string vazia. */
function rpcField(data: unknown, field: string): string {
  if (!data || typeof data !== "object") return "";
  const value = (data as Record<string, unknown>)[field];
  return typeof value === "string" ? value : "";
}

/**
 * Muda o estado de um serviço do cliente (`set_client_service_state`).
 * - `paused` suspende alertas e novas cobranças preservando valores e ciclos consumidos;
 * - `ended` é definitivo e exige data de encerramento;
 * - `active` retoma a agenda: sem cobrança pendente, cria a do primeiro ciclo de hoje em diante.
 */
export async function setClientServiceState(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const id = identifierSchema.safeParse(formData.get("id"));
  const state = serviceStateSchema.safeParse(formData.get("state"));
  if (!clientId.success || !id.success || !state.success) {
    statusRedirect("/clientes", "service-error");
  }
  const path = `/clientes/${clientId.data}`;
  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("set_client_service_state", {
    p_service_id: id.data,
    p_state: state.data,
  });
  // O serviço precisa ser deste cliente: o id vem do formulário.
  if (
    error ||
    rpcField(data, "status") !== "updated" ||
    rpcField(data, "client_id") !== clientId.data
  ) {
    statusRedirect(path, "service-error");
  }
  revalidateFinancialSurfaces({ clientId: clientId.data, includeCharges: true });
  statusRedirect(
    path,
    state.data === "ended"
      ? "service-ended"
      : state.data === "paused"
        ? "service-paused"
        : "service-resumed",
  );
}

/**
 * Repõe a cobrança de um serviço recorrente ativo que ficou sem nenhuma pendente — depois de
 * um cancelamento sem gerar o próximo ciclo, de uma exclusão ou de dados antigos.
 */
export async function restoreServiceCycle(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!clientId.success || !id.success) statusRedirect("/clientes", "service-error");
  const path = `/clientes/${clientId.data}`;
  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("restore_service_cycle", { p_service_id: id.data });
  const status = rpcField(data, "status");
  if (error || !status || status === "not_found" || rpcField(data, "client_id") !== clientId.data) {
    statusRedirect(path, "service-error");
  }
  revalidateFinancialSurfaces({ clientId: clientId.data, includeCharges: true });
  statusRedirect(
    path,
    status === "scheduled"
      ? "service-cycle-restored"
      : status === "already_pending"
        ? "service-cycle-present"
        : "service-cycle-blocked",
  );
}

/**
 * Venda única ativa que ficou sem cobrança nenhuma volta a ter as parcelas (ADR-0033). Sem isto
 * ela seguia "Ativa" na ficha sem aparecer em Cobranças nem em Alertas.
 */
export async function restoreSingleServiceCharges(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!clientId.success || !id.success) statusRedirect("/clientes", "service-error");
  const path = `/clientes/${clientId.data}`;
  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("restore_single_service_charges", {
    p_service_id: id.data,
  });
  if (error || !data || data === "not_found") statusRedirect(path, "service-error");
  if (data === "blocked") statusRedirect(path, "service-charges-blocked");
  revalidateFinancialSurfaces({ clientId: clientId.data, includeCharges: true });
  statusRedirect(path, "service-charges-restored");
}

/**
 * Remove o serviço e suas cobranças. Sem `force`, qualquer pagamento confirmado bloqueia;
 * com `force`, o dono já assumiu na interface que a receita sai do histórico (ADR-0016).
 */
export async function deleteClientService(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!clientId.success || !id.success) statusRedirect("/clientes", "delete-error");
  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("delete_client_service_cascade", {
    p_force: formData.get("force") === "on",
    p_service_id: id.data,
  });
  const path = `/clientes/${clientId.data}`;
  if (error || data === "not_found") statusRedirect(path, "delete-error");
  if (data === "documents_attached") statusRedirect(path, "service-documents-attached");
  if (data === "blocked") statusRedirect(path, "service-delete-blocked");
  revalidateFinancialSurfaces({ clientId: clientId.data, includeCharges: true });
  statusRedirect(path, "deleted");
}

/**
 * Parcelas pendentes de uma venda parcelada saem juntas (ADR-0033); as pagas ficam no histórico
 * e, se nada foi pago, o serviço sai também. Sempre termina em redirecionamento.
 */
async function deletePendingInstallments(
  supabase: Awaited<ReturnType<typeof requireWorkspaceContext>>["supabase"],
  chargeId: string,
  clientId: string,
  path: string,
): Promise<never> {
  const { data, error } = await supabase.rpc("delete_pending_installments", {
    p_charge_id: chargeId,
  });
  const result = data && typeof data === "object" && !Array.isArray(data) ? data : {};
  const status = typeof result.status === "string" ? result.status : null;
  if (error || status === null || status === "not_found") statusRedirect(path, "delete-error");
  if (status === "blocked") statusRedirect(path, "delete-blocked");
  if (status === "documents_attached") statusRedirect(path, "installments-documents-attached");
  revalidateFinancialSurfaces({ clientId: clientId || null, includeCharges: true });
  statusRedirect(
    path,
    result.service_removed === true ? "installments-deleted-service" : "installments-deleted",
  );
}

export async function deleteOperationalRecord(formData: FormData) {
  const values = operationalDeletionSchema.safeParse({
    clientId: formData.get("clientId") ?? "",
    id: formData.get("id"),
    recordType: formData.get("recordType"),
  });
  if (!values.success) statusRedirect("/dashboard", "error");
  const { supabase } = await requireWorkspaceContext();
  const fallback =
    values.data.recordType === "service"
      ? `/clientes/${values.data.clientId}`
      : values.data.recordType === "charge"
        ? values.data.clientId
          ? `/clientes/${values.data.clientId}`
          : "/cobrancas"
        : values.data.recordType === "expense"
          ? "/despesas"
          : "/dominios";
  const path = resolveReturnTo(formData.get("returnTo"), fallback);
  if (values.data.recordType === "charge" && formData.get("scope") === "installments") {
    await deletePendingInstallments(supabase, values.data.id, values.data.clientId, path);
  }
  const { data, error } = await supabase.rpc("delete_workspace_record", {
    p_record_id: values.data.id,
    p_record_type: values.data.recordType,
  });
  if (error || data === "not_found") statusRedirect(path, "delete-error");
  if (data === "blocked") statusRedirect(path, "delete-blocked");
  if (values.data.recordType === "charge") {
    revalidateFinancialSurfaces({
      clientId: values.data.clientId || null,
      includeCharges: true,
    });
  } else if (values.data.recordType === "expense") {
    revalidateFinancialSurfaces({
      clientId: values.data.clientId || null,
      includeExpenses: true,
    });
  } else if (values.data.recordType === "service") {
    revalidateFinancialSurfaces({ clientId: values.data.clientId, includeCharges: true });
  } else {
    revalidatePath(pathOnly(path));
    revalidatePath("/dashboard");
  }
  statusRedirect(path, "deleted");
}

/**
 * Exclusão corretiva de cobrança/despesa já paga: remove metadados fiscais no banco
 * e limpa o Storage privado com os object_paths devolvidos pela RPC.
 */
export async function deletePaidFinancialRecord(formData: FormData) {
  const values = paidFinancialDeletionSchema.safeParse({
    id: formData.get("id"),
    recordType: formData.get("recordType"),
    returnTo: formData.get("returnTo") ?? "",
  });
  const fallback =
    values.success && values.data.recordType === "expense" ? "/despesas" : "/cobrancas";
  if (!values.success) statusRedirect(fallback, "delete-error");

  const returnTo = resolveReturnTo(
    values.data.returnTo && values.data.returnTo !== "" ? values.data.returnTo : null,
    fallback,
  );

  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("delete_paid_financial_record", {
    p_record_id: values.data.id,
    p_record_type: values.data.recordType,
  });
  const result = parsePaidDeleteResult(data);
  if (error || result.status === "not_found") statusRedirect(returnTo, "delete-error");
  if (result.status === "blocked") statusRedirect(returnTo, "delete-blocked");
  if (result.status !== "deleted") statusRedirect(returnTo, "delete-error");

  let storageCleanupFailed = false;
  if (result.objectPaths.length) {
    const { error: storageError } = await supabase.storage
      .from("workspace-documents")
      .remove(result.objectPaths);
    storageCleanupFailed = Boolean(storageError);
  }

  const clientMatch = returnTo.match(/^\/clientes\/([0-9a-f-]{36})$/i);
  revalidateFinancialSurfaces({
    clientId: clientMatch?.[1] ?? null,
    includeCharges: values.data.recordType === "charge",
    includeExpenses: values.data.recordType === "expense",
  });
  statusRedirect(returnTo, storageCleanupFailed ? "paid-deleted-storage-pending" : "paid-deleted");
}

/**
 * Guarda limite e percentual da calculadora no cliente, para o mês seguinte já vir preenchido.
 * É conveniência: a cobrança já foi gravada, então uma falha aqui não a desfaz nem a esconde.
 * O filtro por workspace repete a RLS, como em toda escrita deste arquivo.
 */
async function rememberCommissionTerms(
  supabase: Awaited<ReturnType<typeof requireWorkspaceContext>>["supabase"],
  workspaceId: string,
  clientId: string,
  formData: FormData,
) {
  if (formData.get("commissionCalculator") !== "on") return;
  if (formData.get("commissionRemember") !== "on") return;
  const terms = readCommissionTerms(
    String(formData.get("commissionThreshold") ?? ""),
    String(formData.get("commissionRate") ?? ""),
  );
  if (!terms) return;
  await supabase
    .from("clients")
    .update({ commission_rate: terms.rate, commission_threshold: terms.threshold })
    .eq("id", clientId)
    .eq("workspace_id", workspaceId);
}

/** "Sem data prevista" marcado vira vencimento nulo (ADR-0032); o campo de data é ignorado. */
function chargeDueDate(formData: FormData) {
  return formData.get("noDueDate") === "on" ? null : formData.get("dueDate");
}

export async function createCharge(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = chargeSchema.safeParse({
    additionalFee: formData.get("additionalFee"),
    additionalFeeIsRevenue: formData.get("additionalFeeNature") ?? "",
    alreadyPaid: formData.get("alreadyPaid") === "on",
    clientEntityId: formData.get("clientEntityId"),
    clientId: formData.get("clientId"),
    companyRevenue: formData.get("companyRevenue"),
    description: formData.get("description"),
    dueDate: chargeDueDate(formData),
    mediaBudget: formData.get("mediaBudget"),
    notes: formData.get("notes"),
    paymentMethod: formData.get("paymentMethod"),
  });
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, chargeLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const returnTo = resolveReturnTo(formData.get("returnTo"), `/clientes/${values.data.clientId}`);
  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  // "Já paga" usa o vencimento como data do pagamento: no futuro, o painel contaria dinheiro
  // que ainda não entrou. O banco repete a regra.
  const paidOn = values.data.alreadyPaid ? values.data.dueDate : null;
  if (paidOn !== null && !acceptedPaidOn(paidOn, workspaceTimezone)) {
    return rejectSubmission(formData, futurePaymentMessage, { dueDate: futurePaymentMessage });
  }
  const entity = await resolveClientEntity(
    supabase,
    workspaceId,
    values.data.clientId,
    values.data.clientEntityId,
  );
  if (entity.id === undefined) {
    return rejectSubmission(formData, foreignEntityMessage, {
      clientEntityId: foreignEntityMessage,
    });
  }
  // Registrar uma cobrança passada já quitada evita ter que inventar histórico depois.
  const settled = paidOn !== null;
  // Cobrança manual nunca vincula serviço: client_service_id nulo evita que
  // settle_charge_and_schedule_next trate o lançamento como ciclo da agenda.
  const { data, error } = await supabase
    .from("charges")
    .insert({
      additional_fee: values.data.additionalFee,
      additional_fee_is_revenue: values.data.additionalFeeIsRevenue,
      client_entity_id: entity.id,
      client_id: values.data.clientId,
      client_service_id: null,
      company_revenue: values.data.companyRevenue,
      description: values.data.description,
      due_date: values.data.dueDate,
      media_budget: values.data.mediaBudget,
      notes: optional(values.data.notes),
      paid_at: paidOn ? new Date(`${paidOn}T12:00:00.000Z`).toISOString() : null,
      payment_method: settled ? values.data.paymentMethod : null,
      status: settled ? "paid" : "pending",
      workspace_id: workspaceId,
    })
    .select("id")
    .single();
  if (error || !data) return rejectSubmission(formData, databaseErrorMessage(error));
  await rememberCommissionTerms(supabase, workspaceId, values.data.clientId, formData);
  revalidateFinancialSurfaces({ clientId: values.data.clientId, includeCharges: true });
  if (returnTo.startsWith("/clientes/")) {
    statusRedirect(`${returnTo}#cobrancas-pendentes`, "charge-created");
  }
  statusRedirect(withSearch(returnTo, { focus: data.id }), settled ? "created-paid" : "created");
}

/**
 * Corrige uma cobrança ainda pendente: descrição, vencimento, valores e observações.
 * Paga e cancelada ficam de fora — o que já foi liquidado não é reescrito. Remarcar a
 * cobrança do ciclo atual de um serviço também move o "próximo vencimento" dele (trigger
 * `charges_sync_service_cycle`), para o ciclo seguinte nascer a partir da data nova.
 */
export async function updateCharge(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = chargeEditSchema.safeParse({
    additionalFee: formData.get("additionalFee"),
    additionalFeeIsRevenue: formData.get("additionalFeeNature") ?? "",
    companyRevenue: formData.get("companyRevenue"),
    description: formData.get("description"),
    dueDate: chargeDueDate(formData),
    id: formData.get("id"),
    mediaBudget: formData.get("mediaBudget"),
    notes: formData.get("notes"),
  });
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, chargeLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/cobrancas");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  // A empresa/marca só muda quando o formulário a oferece (cliente com empresas ativas). Sem
  // o campo, o vínculo atual fica como está — inclusive com empresa já arquivada.
  let entityChange: { client_entity_id: string | null } | null = null;
  if (formData.has("clientEntityId")) {
    const clientId = identifierSchema.safeParse(formData.get("clientId"));
    const entityId = String(formData.get("clientEntityId") ?? "").trim();
    const entity = clientId.success
      ? await resolveClientEntity(supabase, workspaceId, clientId.data, entityId)
      : {};
    if (!clientId.success || entity.id === undefined) {
      return rejectSubmission(formData, foreignEntityMessage, {
        clientEntityId: foreignEntityMessage,
      });
    }
    entityChange = { client_entity_id: entity.id };
  }
  let request = supabase
    .from("charges")
    .update({
      additional_fee: values.data.additionalFee,
      additional_fee_is_revenue: values.data.additionalFeeIsRevenue,
      company_revenue: values.data.companyRevenue,
      description: values.data.description,
      due_date: values.data.dueDate,
      media_budget: values.data.mediaBudget,
      notes: optional(values.data.notes),
      ...entityChange,
    })
    .eq("id", values.data.id)
    .eq("workspace_id", workspaceId)
    .eq("status", "pending");
  // A empresa foi validada contra este cliente; a cobrança precisa ser dele.
  if (entityChange) request = request.eq("client_id", String(formData.get("clientId")));
  const { data, error } = await request.select("id, client_id").maybeSingle();
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  if (!data) {
    return rejectSubmission(
      formData,
      "Esta cobrança não está mais pendente. Recarregue a página para ver a situação atual.",
    );
  }
  revalidateFinancialSurfaces({ clientId: data.client_id, includeCharges: true });
  statusRedirect(focusIn(returnTo, "/cobrancas", data.id), "charge-updated");
}

export async function markChargePaid(formData: FormData) {
  const values = paymentSchema.safeParse({
    id: formData.get("id"),
    paidOn: formData.get("paidOn") ?? "",
    paymentMethod: formData.get("paymentMethod"),
  });
  const extra = settlementExtraSchema.safeParse({
    amount: formData.get("extraAmount") ?? "",
    description: formData.get("extraDescription") ?? "",
    isRevenue: formData.get("extraNature") ?? "",
  });
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/cobrancas");
  if (!values.success) statusRedirect(returnTo, "invalid");
  if (!extra.success) statusRedirect(returnTo, "extra-invalid");
  const { supabase, userId, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  const paidOn = acceptedPaidOn(values.data.paidOn, workspaceTimezone);
  if (paidOn === null) statusRedirect(returnTo, "payment-date-invalid");

  // Comprovante é opcional. Um arquivo recusado barra a baixa antes de ela acontecer:
  // pagar sem o comprovante que o usuário acabou de escolher seria um efeito surpresa.
  const proofEntry = formData.get("proof");
  const proof = proofEntry instanceof File && proofEntry.size > 0 ? proofEntry : null;
  const proofInspection = proof ? await inspectFiscalDocument(proof) : null;
  if (proofInspection && !proofInspection.ok) {
    statusRedirect(returnTo, proofInspection.code === "size" ? "proof-too-large" : "proof-invalid");
  }

  const { error } = await supabase.rpc("settle_charge_and_schedule_next", {
    p_charge_id: values.data.id,
    p_paid_on: paidOn,
    p_payment_method: values.data.paymentMethod,
    // Extra só vai quando existe: sem ele a chamada é a mesma de antes da ADR-0030.
    ...(extra.data.amount > 0
      ? {
          p_extra_amount: extra.data.amount,
          p_extra_description: extra.data.description || undefined,
          p_extra_is_revenue: extra.data.isRevenue,
        }
      : {}),
  });
  if (error) {
    // Segunda aba ou clique repetido: a cobrança já foi recebida, e dizer só "erro" fazia
    // parecer que o pagamento não tinha entrado.
    const { data: current } = await supabase
      .from("charges")
      .select("status")
      .eq("id", values.data.id)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (current?.status === "paid") {
      revalidateFinancialSurfaces({ includeCharges: true });
      statusRedirect(returnTo, "charge-already-settled");
    }
    statusRedirect(returnTo, "error");
  }

  // A cobrança já está paga aqui. Se o envio do comprovante falhar, o pagamento fica e o
  // aviso diz que dá para anexar de novo na própria cobrança.
  let proofStored: boolean | null = null;
  if (proof && proofInspection?.ok) {
    proofStored =
      (await storeFiscalDocument({
        entityId: values.data.id,
        entityType: "charge",
        extension: proofInspection.extension,
        file: proof,
        kind: "payment_proof",
        supabase,
        userId,
        workspaceId,
      })) === "ok";
  }

  const clientMatch = returnTo.match(/^\/clientes\/([0-9a-f-]{36})$/i);
  revalidateFinancialSurfaces({
    clientId: clientMatch?.[1] ?? null,
    includeCharges: true,
  });
  // Sem `focus`: a cobrança acabou de descer para o bloco das resolvidas, e arrastar a
  // tela até lá tiraria o usuário de onde ele estava trabalhando.
  statusRedirect(
    returnTo,
    // A falha do anexo tem prioridade: é a única coisa que o usuário precisa refazer.
    proofStored === false
      ? "paid-proof-error"
      : extra.data.amount > 0
        ? "paid-extra"
        : proofStored
          ? "paid-proof"
          : "paid",
  );
}

/** Teto da baixa em lote: a ficha lista no máximo 50 pendentes. */
const bulkSettleLimit = 50;

/**
 * Recebe de uma vez as cobranças vencidas que o usuário viu na ficha do cliente. Só os ids
 * enviados entram, e ainda assim apenas os que forem deste cliente, deste workspace e
 * continuarem pendentes. A ordem é a do vencimento para a agenda de cada serviço avançar
 * ciclo a ciclo, como avançaria pagando uma por uma.
 */
export async function settleChargesInBulk(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  if (!clientId.success) statusRedirect("/clientes", "invalid");
  const returnTo = `/clientes/${clientId.data}`;
  const ids = identifierSchema
    .array()
    .min(1)
    .max(bulkSettleLimit)
    .safeParse([...new Set(formData.getAll("chargeId").map(String))]);
  const payment = paymentSchema.omit({ id: true }).safeParse({
    paidOn: formData.get("paidOn") ?? "",
    paymentMethod: formData.get("paymentMethod"),
  });
  if (!ids.success || !payment.success) statusRedirect(returnTo, "invalid");
  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  const paidOn = acceptedPaidOn(payment.data.paidOn, workspaceTimezone);
  if (paidOn === null) statusRedirect(returnTo, "payment-date-invalid");

  const { data: charges, error } = await supabase
    .from("charges")
    .select("id")
    .in("id", ids.data)
    .eq("client_id", clientId.data)
    .eq("workspace_id", workspaceId)
    .eq("status", "pending")
    .order("due_date");
  if (error || !charges?.length) statusRedirect(returnTo, "error");

  let settled = 0;
  for (const charge of charges) {
    const { error: settleError } = await supabase.rpc("settle_charge_and_schedule_next", {
      p_charge_id: charge.id,
      p_paid_on: paidOn,
      p_payment_method: payment.data.paymentMethod,
    });
    if (settleError) break;
    settled += 1;
  }
  revalidateFinancialSurfaces({ clientId: clientId.data, includeCharges: true });
  statusRedirect(returnTo, settled === charges.length ? "bulk-paid" : "bulk-partial");
}

const paymentDateCorrectionSchema = z.object({ id: identifierSchema, paidOn: z.iso.date() });

/**
 * Corrige o dia em que uma cobrança paga foi recebida (ADR-0031). Antes, um dia errado na
 * baixa obrigava a excluir a cobrança paga e lançá-la de novo. Só a data muda: valor, forma de
 * pagamento, vencimento e agenda do serviço ficam como estão.
 */
export async function correctChargePaymentDate(formData: FormData) {
  const values = paymentDateCorrectionSchema.safeParse({
    id: formData.get("id"),
    paidOn: formData.get("paidOn"),
  });
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/cobrancas");
  if (!values.success) statusRedirect(returnTo, "invalid");
  const { supabase, workspaceTimezone } = await requireWorkspaceContext();
  if (!acceptedPaidOn(values.data.paidOn, workspaceTimezone)) {
    statusRedirect(returnTo, "payment-date-invalid");
  }
  const { error } = await supabase.rpc("correct_charge_payment_date", {
    p_charge_id: values.data.id,
    p_paid_on: values.data.paidOn,
  });
  if (error) statusRedirect(returnTo, "error");
  revalidateFinancialSurfaces({ includeCharges: true });
  statusRedirect(focusIn(returnTo, "/cobrancas", values.data.id), "payment-date-corrected");
}

export async function recordChargeDelayReason(formData: FormData) {
  const values = delayReasonSchema.safeParse({
    code: formData.get("code"),
    id: formData.get("id"),
    reason: formData.get("reason"),
  });
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/cobrancas");
  if (!values.success) statusRedirect(returnTo, "invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("charges")
    .update({
      delay_reason: values.data.reason,
      delay_reason_code: values.data.code,
      delay_recorded_at: new Date().toISOString(),
    })
    .eq("id", values.data.id)
    .eq("workspace_id", workspaceId)
    .eq("status", "pending")
    .select("id")
    .single();
  if (error || !data) statusRedirect(returnTo, "error");
  revalidateFinancialSurfaces({ includeCharges: true });
  statusRedirect(returnTo, "delay-recorded");
}

/**
 * Cancela uma cobrança pendente (`cancel_charge`). Se ela era o ciclo atual de um serviço
 * recorrente, a agenda passa para o ciclo seguinte e, salvo pedido contrário, a cobrança dele
 * já nasce — antes o serviço ficava ativo sem nenhuma cobrança e parava de faturar.
 */
export async function cancelCharge(formData: FormData) {
  const values = cancellationSchema.safeParse({
    code: formData.get("code"),
    id: formData.get("id"),
    reason: formData.get("reason"),
    // Sem o campo (cobrança avulsa), o padrão vale; com ele, a caixa desmarcada não é enviada.
    scheduleNext: formData.has("scheduleNextField") ? formData.get("scheduleNext") === "on" : true,
  });
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/cobrancas");
  if (!values.success) statusRedirect(returnTo, "cancel-invalid");
  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("cancel_charge", {
    p_charge_id: values.data.id,
    p_reason: values.data.reason,
    p_reason_code: values.data.code,
    p_schedule_next: values.data.scheduleNext,
  });
  const status = rpcField(data, "status");
  if (error || !status) statusRedirect(returnTo, "error");
  const focused = focusIn(returnTo, "/cobrancas", values.data.id);
  if (status === "not_pending") statusRedirect(focused, "error");
  revalidateFinancialSurfaces({
    clientId: rpcField(data, "client_id") || null,
    includeCharges: true,
  });
  const scheduled = Boolean((data as { scheduled?: unknown }).scheduled);
  statusRedirect(focused, scheduled ? "cancelled-next-scheduled" : "cancelled");
}

type ActionSupabase = Awaited<ReturnType<typeof requireWorkspaceContext>>["supabase"];

/**
 * Nome próprio de categoria (ADR-0034): reaproveita a opção salva com a mesma grafia, sem
 * diferenciar maiúsculas, para "coworking" e "Coworking" não virarem duas categorias. A opção
 * nova só entra na lista depois que a despesa foi salva, por `rememberExpenseCategory`.
 */
async function resolveExpenseCategory(
  supabase: ActionSupabase,
  workspaceId: string,
  category: string,
): Promise<{ category: string; isNew: boolean }> {
  if (isDefaultExpenseCategory(category)) return { category, isNew: false };
  // Compara aqui, e não com `ilike`: no PostgREST o `*` também é curinga, e "C*" casaria com
  // qualquer categoria começada por C. A regra é a mesma do índice único: só maiúsculas.
  const { data } = await supabase
    .from("expense_categories")
    .select("name")
    .eq("workspace_id", workspaceId)
    .eq("active", true)
    .is("archived_at", null)
    .limit(500);
  const wanted = category.toLocaleLowerCase("pt-BR");
  const saved = (data ?? []).find((row) => row.name.toLocaleLowerCase("pt-BR") === wanted);
  return saved ? { category: saved.name, isNew: false } : { category, isNew: true };
}

/** Falhar aqui não desfaz a despesa: a categoria já está nela, só não vira opção da lista. */
async function rememberExpenseCategory(
  supabase: ActionSupabase,
  workspaceId: string,
  resolved: { category: string; isNew: boolean },
) {
  if (!resolved.isNew) return;
  await supabase
    .from("expense_categories")
    .insert({ name: resolved.category, workspace_id: workspaceId });
}

/** Tira uma categoria criada pelo usuário da lista; as despesas que a usam continuam iguais. */
export async function archiveExpenseCategory(
  rawId: string,
): Promise<{ message?: string; ok: boolean }> {
  const id = identifierSchema.safeParse(rawId);
  if (!id.success) return { message: "Categoria inválida.", ok: false };
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("expense_categories")
    .update({ active: false, archived_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("workspace_id", workspaceId)
    .select("id")
    .maybeSingle();
  if (error) return { message: databaseErrorMessage(error), ok: false };
  if (!data) return { message: "Esta categoria não está mais na lista.", ok: false };
  revalidatePath("/despesas");
  revalidatePath("/alertas");
  return { ok: true };
}

export async function createExpense(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = expenseSchema.safeParse({
    amount: formData.get("amount"),
    category: formData.get("category"),
    clientEntityId: formData.get("clientEntityId"),
    clientId: formData.get("clientId"),
    description: formData.get("description"),
    dueDate: formData.get("dueDate"),
    enableRecurrence: formData.get("enableRecurrence") === "on",
    expenseType: formData.get("expenseType"),
    notes: formData.get("notes"),
    recurrenceFrequency: formData.get("recurrenceFrequency") || undefined,
    status: formData.get("status"),
    ...readExpenseOwnership(formData),
  });
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, expenseLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  if (values.data.status === "paid" && !acceptedPaidOn(values.data.dueDate, workspaceTimezone)) {
    return rejectSubmission(formData, futurePaymentMessage, { dueDate: futurePaymentMessage });
  }
  const clientId = values.data.clientId || null;
  const entity = await resolveClientEntity(
    supabase,
    workspaceId,
    clientId,
    values.data.clientEntityId,
  );
  if (entity.id === undefined) {
    return rejectSubmission(formData, foreignEntityMessage, {
      clientEntityId: foreignEntityMessage,
    });
  }
  // Renovação de domínio: o vencimento vem do banco, não do formulário.
  const domainId = identifierSchema.safeParse(formData.get("domainId"));
  let renewal: { domain_id: string; domain_renewal_on: string } | null = null;
  if (domainId.success) {
    const { data: domain } = await supabase
      .from("domains")
      .select("id, expires_on")
      .eq("id", domainId.data)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!domain) return rejectSubmission(formData, "Este domínio não está mais na lista.");
    renewal = { domain_id: domain.id, domain_renewal_on: domain.expires_on };
    const { data: existing } = await supabase
      .from("expenses")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("domain_id", domain.id)
      .eq("domain_renewal_on", domain.expires_on)
      .maybeSingle();
    if (existing) statusRedirect(`/despesas?focus=${existing.id}`, "domain-expense-exists");
  }
  const productId = identifierSchema.safeParse(formData.get("productId"));
  const category = await resolveExpenseCategory(supabase, workspaceId, values.data.category);
  // O nome só existe no repasse: o banco recusa um pagador em custo da empresa ou pessoal.
  const reimbursedBy = values.data.expenseScope === "third_party" ? values.data.reimbursedBy : null;

  let createdId = "";
  if (values.data.enableRecurrence && values.data.expenseType === "fixed") {
    const { data: created, error } = await supabase.rpc("create_expense_with_recurrence", {
      p_amount: values.data.amount,
      p_auto_pay: values.data.autoPay,
      p_category: category.category,
      p_client_entity_id: entity.id ?? undefined,
      p_client_id: clientId ?? undefined,
      p_description: values.data.description,
      p_due_date: values.data.dueDate,
      p_enable_recurrence: true,
      p_expense_scope: values.data.expenseScope,
      p_expense_type: values.data.expenseType,
      p_notes: optional(values.data.notes) ?? undefined,
      // Mensal fica implícita: a chamada continua igual à de antes da opção de frequência.
      p_recurrence_frequency:
        values.data.recurrenceFrequency === "monthly" ? undefined : values.data.recurrenceFrequency,
      p_reimbursed_by: reimbursedBy ?? undefined,
      p_status: values.data.status,
    });
    if (error) return rejectSubmission(formData, databaseErrorMessage(error));
    createdId = rpcField(created, "expense_id");
    if (renewal && createdId) {
      await supabase
        .from("expenses")
        .update(renewal)
        .eq("id", createdId)
        .eq("workspace_id", workspaceId);
    }
  } else {
    const { data: created, error } = await supabase
      .from("expenses")
      .insert({
        amount: values.data.amount,
        auto_pay: values.data.autoPay,
        category: category.category,
        client_entity_id: entity.id,
        client_id: clientId,
        description: values.data.description,
        ...renewal,
        due_date: values.data.dueDate,
        expense_scope: values.data.expenseScope,
        expense_type: values.data.expenseType,
        notes: optional(values.data.notes),
        reimbursed_by: reimbursedBy,
        // Despesa já paga é ancorada na data informada, como a cobrança já paga: usar "agora"
        // jogava um custo antigo no período de hoje e o resultado do painel não fechava.
        paid_at:
          values.data.status === "paid"
            ? new Date(`${values.data.dueDate}T12:00:00.000Z`).toISOString()
            : null,
        status: values.data.status,
        workspace_id: workspaceId,
      })
      .select("id")
      .single();
    if (error || !created) return rejectSubmission(formData, databaseErrorMessage(error));
    createdId = created.id;
  }

  // Custo de um produto próprio (ADR-0043). A FK recusa produto de outro workspace.
  if (createdId && productId.success) {
    await supabase
      .from("expenses")
      .update({ product_id: productId.data })
      .eq("id", createdId)
      .eq("workspace_id", workspaceId);
    revalidatePath(`/produtos/${productId.data}`);
  }
  // O banco nasce com "saiu da conta da empresa"; só o pago por fora precisa ser gravado.
  if (createdId && values.data.expenseScope !== "company" && !values.data.paidByCompany) {
    await writePaidByCompany(supabase, workspaceId, createdId, false);
  }
  await rememberExpenseCategory(supabase, workspaceId, category);
  revalidateFinancialSurfaces({ clientId, includeExpenses: true });
  if (renewal) revalidatePath("/dominios");
  // A despesa nova abre em destaque: sem isso ela podia cair fora da primeira página.
  statusRedirect(createdId ? `/despesas?focus=${createdId}` : "/despesas", "created");
}

/** Corrige uma despesa ainda não paga; a paga não é reescrita por aqui. */
export async function updateExpense(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = expenseEditSchema.safeParse({
    amount: formData.get("amount"),
    category: formData.get("category"),
    clientEntityId: formData.get("clientEntityId"),
    clientId: formData.get("clientId"),
    description: formData.get("description"),
    dueDate: formData.get("dueDate"),
    enableRecurrence: formData.get("enableRecurrence") === "on",
    id: formData.get("id"),
    notes: formData.get("notes"),
    recurrenceFrequency: formData.get("recurrenceFrequency") || undefined,
    ...readExpenseOwnership(formData),
  });
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, expenseLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const clientId = values.data.clientId || null;
  const entity = await resolveClientEntity(
    supabase,
    workspaceId,
    clientId,
    values.data.clientEntityId,
  );
  if (entity.id === undefined) {
    return rejectSubmission(formData, foreignEntityMessage, {
      clientEntityId: foreignEntityMessage,
    });
  }
  const category = await resolveExpenseCategory(supabase, workspaceId, values.data.category);
  // Dados, cliente e recorrência na mesma transação. A mudança vale desta ocorrência em diante:
  // as já pagas da série não são reescritas.
  const { data, error } = await supabase.rpc("update_pending_expense", {
    p_amount: values.data.amount,
    p_auto_pay: values.data.autoPay,
    p_category: category.category,
    p_client_entity_id: entity.id ?? undefined,
    p_client_id: clientId ?? undefined,
    p_description: values.data.description,
    p_due_date: values.data.dueDate,
    p_expense_id: values.data.id,
    p_expense_scope: values.data.expenseScope,
    // Sem o campo, a empresa atual (já arquivada) fica como está; vale só para o mesmo cliente.
    p_keep_entity: !formData.has("clientEntityId"),
    p_notes: optional(values.data.notes) ?? undefined,
    // Custo da empresa sempre sai da conta dela (ADR-0037).
    p_paid_by_company: values.data.expenseScope === "company" || values.data.paidByCompany,
    p_recurrence_frequency: values.data.enableRecurrence
      ? values.data.recurrenceFrequency
      : undefined,
    p_reimbursed_by:
      values.data.expenseScope === "third_party" ? values.data.reimbursedBy : undefined,
  });
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  if (rpcField(data, "status") !== "updated") {
    return rejectSubmission(
      formData,
      "Esta despesa não está mais a pagar. Recarregue a página para ver a situação atual.",
    );
  }
  // Pessoal e repasse: a escolha vale para a série inteira, como no botão dos detalhes.
  if (values.data.expenseScope !== "company") {
    await writePaidByCompany(supabase, workspaceId, values.data.id, values.data.paidByCompany);
  }
  await rememberExpenseCategory(supabase, workspaceId, category);
  // As duas fichas mudam quando a despesa troca de cliente.
  const previousClientId = rpcField(data, "previous_client_id") || null;
  if (previousClientId && previousClientId !== clientId) {
    revalidatePath(`/clientes/${previousClientId}`);
  }
  revalidateFinancialSurfaces({ clientId, includeExpenses: true });
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/despesas");
  statusRedirect(focusIn(returnTo, "/despesas", values.data.id), "expense-updated");
}

/** Guarda que o usuário não quer transformar esta despesa repetida em recorrente. */
export async function dismissRepetitionSuggestion(formData: FormData) {
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/despesas");
  const signature = z.string().trim().min(3).max(260).safeParse(formData.get("signature"));
  if (!signature.success) statusRedirect(returnTo, "invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase
    .from("expense_suggestion_dismissals")
    .insert({ signature: signature.data, workspace_id: workspaceId });
  // Já dispensada em outra aba: o pedido está atendido.
  if (error && error.code !== "23505") statusRedirect(returnTo, "error");
  revalidatePath("/despesas");
  statusRedirect(returnTo, "suggestion-dismissed");
}

/** Mesma correção da cobrança paga (ADR-0031), para a despesa paga num dia errado. */
export async function correctExpensePaymentDate(formData: FormData) {
  const values = paymentDateCorrectionSchema.safeParse({
    id: formData.get("id"),
    paidOn: formData.get("paidOn"),
  });
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/despesas");
  if (!values.success) statusRedirect(returnTo, "invalid");
  const { supabase, workspaceTimezone } = await requireWorkspaceContext();
  if (!acceptedPaidOn(values.data.paidOn, workspaceTimezone)) {
    statusRedirect(returnTo, "payment-date-invalid");
  }
  const { error } = await supabase.rpc("correct_expense_payment_date", {
    p_expense_id: values.data.id,
    p_paid_on: values.data.paidOn,
  });
  if (error) statusRedirect(returnTo, "error");
  revalidateFinancialSurfaces({ includeExpenses: true });
  statusRedirect(focusIn(returnTo, "/despesas", values.data.id), "payment-date-corrected");
}

/** Liga ou desliga "saiu da conta da empresa" numa despesa pessoal ou de repasse, paga ou não. */
export async function setExpensePaidByCompany(formData: FormData) {
  const id = identifierSchema.safeParse(formData.get("id"));
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/despesas");
  if (!id.success) statusRedirect(returnTo, "error");
  const value = formData.get("value") === "on";
  const { supabase, workspaceId } = await requireWorkspaceContext();
  if (!(await writePaidByCompany(supabase, workspaceId, id.data, value))) {
    statusRedirect(returnTo, "error");
  }
  revalidateFinancialSurfaces({ includeExpenses: true });
  statusRedirect(
    focusIn(returnTo, "/despesas", id.data),
    value ? "expense-paid-by-company" : "expense-paid-personally",
  );
}

export async function markExpensePaid(formData: FormData) {
  const id = identifierSchema.safeParse(formData.get("id"));
  // A baixa também sai da central de alertas; o retorno volta para onde o clique nasceu.
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/despesas");
  const paidOnInput = paidOnSchema.safeParse(formData.get("paidOn") ?? "");
  const methodInput = expensePaymentMethodSchema.safeParse(formData.get("paymentMethod") ?? "");
  if (!id.success || !paidOnInput.success || !methodInput.success) {
    statusRedirect(returnTo, "error");
  }
  const { supabase, userId, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  const paidOn = acceptedPaidOn(paidOnInput.data, workspaceTimezone);
  if (paidOn === null) statusRedirect(returnTo, "payment-date-invalid");

  // Nota fiscal opcional, como o comprovante da cobrança: arquivo recusado barra a baixa antes
  // dela acontecer, para não pagar sem o anexo que o usuário acabou de escolher.
  const invoiceEntry = formData.get("invoice");
  const invoice = invoiceEntry instanceof File && invoiceEntry.size > 0 ? invoiceEntry : null;
  const invoiceInspection = invoice ? await inspectFiscalDocument(invoice) : null;
  if (invoiceInspection && !invoiceInspection.ok) {
    statusRedirect(
      returnTo,
      invoiceInspection.code === "size" ? "invoice-too-large" : "invoice-invalid",
    );
  }

  // De onde saiu o dinheiro (ADR-0041). No pagamento dividido o valor vem do banco, não do
  // formulário: a divisão é conferida contra a despesa de verdade, e o RPC confere de novo.
  let amountCents = 0;
  if (formData.get("paidFrom") === "split") {
    const { data: expenseRow } = await supabase
      .from("expenses")
      .select("amount")
      .eq("id", id.data)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    amountCents = persistedToCents(expenseRow?.amount ?? 0) ?? 0;
  }
  const source = readPaymentSource(formData, amountCents);
  if (!source.ok) statusRedirect(returnTo, "expense-payment-source-invalid");

  const { data, error } = await supabase.rpc("settle_expense_and_schedule_next", {
    p_expense_id: id.data,
    p_paid_on: paidOn,
    p_payment_method: methodInput.data || undefined,
    ...source.args,
  });
  if (error || !data || typeof data !== "object") statusRedirect(returnTo, "error");
  const status =
    typeof (data as { status?: unknown }).status === "string"
      ? (data as { status: string }).status
      : "";
  if (status === "not_found") statusRedirect(returnTo, "error");
  if (status === "already_settled") {
    revalidateFinancialSurfaces({ includeExpenses: true });
    statusRedirect(returnTo, "expense-already-settled");
  }
  if (status !== "settled") statusRedirect(returnTo, "error");

  // A despesa já está paga aqui; se o envio da nota falhar, o aviso manda anexar na própria
  // despesa, em Despesas.
  let invoiceStored: boolean | null = null;
  if (invoice && invoiceInspection?.ok) {
    invoiceStored =
      (await storeFiscalDocument({
        entityId: id.data,
        entityType: "expense",
        extension: invoiceInspection.extension,
        file: invoice,
        kind: "invoice",
        supabase,
        userId,
        workspaceId,
      })) === "ok";
  }
  revalidateFinancialSurfaces({ includeExpenses: true });
  if (invoiceStored !== null) {
    statusRedirect(returnTo, invoiceStored ? "expense-paid-invoice" : "expense-paid-invoice-error");
  }
  const scheduled = Boolean((data as { scheduled?: unknown }).scheduled);
  statusRedirect(returnTo, scheduled ? "expense-next-scheduled" : "paid");
}

export async function stopExpenseRecurrence(formData: FormData) {
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/despesas");
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!id.success) statusRedirect(returnTo, "error");
  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("stop_expense_recurrence", {
    p_expense_id: id.data,
  });
  if (error || !data || typeof data !== "object") statusRedirect(returnTo, "error");
  const status =
    typeof (data as { status?: unknown }).status === "string"
      ? (data as { status: string }).status
      : "";
  if (status === "not_found") statusRedirect(returnTo, "error");
  if (status === "not_recurring") statusRedirect(returnTo, "expense-not-recurring");
  if (status !== "stopped") statusRedirect(returnTo, "error");
  revalidateFinancialSurfaces({ includeExpenses: true });
  statusRedirect(focusIn(returnTo, "/despesas", id.data), "expense-recurrence-stopped");
}

export async function createDomain(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = readDomainForm(formData);
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const clientId = values.data.clientId || null;
  const entity = await resolveClientEntity(
    supabase,
    workspaceId,
    clientId,
    values.data.clientEntityId,
  );
  if (entity.id === undefined) {
    return rejectSubmission(formData, foreignEntityMessage, {
      clientEntityId: foreignEntityMessage,
    });
  }
  const { data: created, error } = await supabase
    .from("domains")
    .insert({
      auto_renew: values.data.autoRenew,
      client_entity_id: entity.id,
      client_id: clientId,
      cost: values.data.cost === "" ? null : values.data.cost,
      domain: values.data.domain,
      expires_on: values.data.expiresOn,
      notes: optional(values.data.notes),
      payment_responsibility: values.data.paymentResponsibility,
      registrar: optional(values.data.registrar),
      status: "active",
      workspace_id: workspaceId,
    })
    .select("id")
    .single();
  if (error || !created) return rejectSubmission(formData, databaseErrorMessage(error));
  revalidatePath("/dominios");
  revalidatePath("/dashboard");
  statusRedirect(`/dominios?focus=${created.id}`, "created");
}

export async function updateDomain(_state: ActionState, formData: FormData): Promise<ActionState> {
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!id.success) return actionError("Domínio não identificado. Recarregue a página.");
  const values = readDomainForm(formData);
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const clientId = values.data.clientId || null;
  const entity = await resolveClientEntity(
    supabase,
    workspaceId,
    clientId,
    values.data.clientEntityId,
  );
  if (entity.id === undefined) {
    return rejectSubmission(formData, foreignEntityMessage, {
      clientEntityId: foreignEntityMessage,
    });
  }
  // Sem o campo, a empresa atual (já arquivada) fica como está; vale só para o mesmo cliente.
  const keepsEntity = !formData.has("clientEntityId") && clientId !== null;
  let request = supabase
    .from("domains")
    .update({
      auto_renew: values.data.autoRenew,
      ...(keepsEntity ? {} : { client_entity_id: entity.id }),
      client_id: clientId,
      cost: values.data.cost === "" ? null : values.data.cost,
      domain: values.data.domain,
      expires_on: values.data.expiresOn,
      notes: optional(values.data.notes),
      payment_responsibility: values.data.paymentResponsibility,
      registrar: optional(values.data.registrar),
    })
    .eq("id", id.data)
    .eq("workspace_id", workspaceId);
  if (keepsEntity) request = request.eq("client_id", clientId);
  const { data, error } = await request.select("id").single();
  if (error || !data) return rejectSubmission(formData, databaseErrorMessage(error));
  revalidatePath("/dominios");
  revalidatePath("/dashboard");
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/dominios");
  statusRedirect(focusIn(returnTo, "/dominios", id.data), "domain-updated");
}

/** Exclusão direta do domínio: diferente de cobrança, não há valor financeiro a preservar. */
export async function deleteDomain(formData: FormData) {
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/dominios");
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!id.success) statusRedirect(returnTo, "delete-error");
  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("delete_domain_record", { p_domain_id: id.data });
  if (error || data !== "deleted") statusRedirect(returnTo, "delete-error");
  revalidatePath("/dominios");
  revalidatePath("/historico");
  revalidatePath("/dashboard");
  statusRedirect(returnTo, "domain-deleted");
}

/** Volta a acompanhar um domínio cancelado, sem precisar excluí-lo e cadastrá-lo de novo. */
export async function reactivateDomain(formData: FormData) {
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/dominios");
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!id.success) statusRedirect(returnTo, "error");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("domains")
    .update({ status: "active" })
    .eq("id", id.data)
    .eq("workspace_id", workspaceId)
    .eq("status", "cancelled")
    .select("id")
    .single();
  if (error || !data) statusRedirect(returnTo, "error");
  revalidatePath("/dominios");
  revalidatePath("/dashboard");
  statusRedirect(focusIn(returnTo, "/dominios", id.data), "domain-reactivated");
}

/**
 * Registra a renovação de um domínio por 1 a 5 anos, sem abrir o formulário. A data mostrada na
 * tela vai junto e precisa ser a gravada: um segundo envio (duas abas, clique repetido) não
 * encontra mais essa data e não empurra o vencimento de novo.
 *
 * Com "lançar como despesa" marcado e custo cadastrado, a renovação vira uma despesa paga hoje
 * (custo anual × anos), na categoria Domínios e ligada ao cliente do domínio. É opcional e
 * explícito: o sistema não decide sozinho que a empresa pagou.
 */
export async function renewDomain(formData: FormData) {
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/dominios");
  const id = identifierSchema.safeParse(formData.get("id"));
  const expiresOn = z.iso.date().safeParse(formData.get("expiresOn"));
  const years = parseRenewalYears(formData.get("years"));
  if (!id.success || !expiresOn.success || years === null) statusRedirect(returnTo, "error");
  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("domains")
    .update({ expires_on: addBillingPeriod(expiresOn.data, "annual", years) })
    .eq("id", id.data)
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .eq("expires_on", expiresOn.data)
    .select("id, domain, cost, client_id, client_entity_id")
    .maybeSingle();
  if (error) statusRedirect(returnTo, "error");
  revalidatePath("/dominios");
  revalidatePath("/alertas");
  revalidatePath("/dashboard");
  if (!data) statusRedirect(returnTo, "domain-renew-stale");

  const costCents = persistedToCents(data.cost);
  if (formData.get("registerExpense") === "on" && costCents !== null && costCents > 0) {
    const today = isoDateInTimeZone(workspaceTimezone);
    const { data: expense, error: expenseError } = await supabase
      .from("expenses")
      .insert({
        // Centavos inteiros até aqui: o número sai com duas casas exatas para o numeric.
        amount: Number(centsToCanonical(costCents * years)),
        category: "domains",
        client_entity_id: data.client_entity_id,
        client_id: data.client_id,
        domain_id: data.id,
        domain_renewal_on: expiresOn.data,
        description: `Renovação de ${data.domain} (${years} ${years === 1 ? "ano" : "anos"})`,
        due_date: today,
        expense_scope: "company",
        expense_type: "variable",
        paid_at: new Date(`${today}T12:00:00.000Z`).toISOString(),
        status: "paid",
        workspace_id: workspaceId,
      })
      .select("id")
      .single();
    // Este vencimento já tinha despesa de renovação: ela vale, e uma segunda contaria em dobro.
    if (expenseError?.code === "23505") {
      statusRedirect(focusIn(returnTo, "/dominios", id.data), "domain-renewed");
    }
    if (expenseError || !expense) {
      statusRedirect(focusIn(returnTo, "/dominios", id.data), "domain-renewed-expense-failed");
    }
    revalidateFinancialSurfaces({ clientId: data.client_id, includeExpenses: true });
    statusRedirect(focusIn(returnTo, "/dominios", id.data), "domain-renewed-with-expense");
  }
  statusRedirect(focusIn(returnTo, "/dominios", id.data), "domain-renewed");
}

export async function cancelDomain(formData: FormData) {
  const returnTo = resolveReturnTo(formData.get("returnTo"), "/dominios");
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!id.success) statusRedirect(returnTo, "error");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("domains")
    .update({ status: "cancelled" })
    .eq("id", id.data)
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .select("id")
    .single();
  if (error || !data) statusRedirect(returnTo, "error");
  revalidatePath("/dominios");
  revalidatePath("/dashboard");
  statusRedirect(
    withSearch(focusIn(returnTo, "/dominios", id.data), { undo: undoToken("domain", id.data) }),
    "domain-cancelled",
  );
}
