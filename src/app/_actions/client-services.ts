"use server";

import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { isoDateInTimeZone } from "@/features/mvp/format";
import { databaseErrorMessage, formErrors } from "@/features/mvp/messages";
import { addBillingPeriod } from "@/features/mvp/recurrence";
import { clientServiceSchema, identifierSchema, serviceEntrySchema } from "@/features/mvp/schemas";
import { actionError, rejectSubmission, type ActionState } from "@/lib/forms/action-state";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

/** "Nome" aqui é o do serviço, não o do cliente. */
const serviceLabels = {
  description: "Descrição do serviço",
  entryAmount: "Valor da entrada",
  entryDueDate: "Vencimento da entrada",
  name: "Nome do serviço",
};

const entryOverlapMessage = "A entrada precisa vencer antes do primeiro vencimento do serviço.";

/**
 * Lê a entrada opcional; `null` quando o usuário não pediu cobrança de entrada. Ela cobre o
 * período antes do primeiro ciclo: vencendo no dia do ciclo ou depois, cobraria o mesmo
 * período duas vezes.
 */
function readServiceEntry(formData: FormData, firstDueDate: string) {
  if (formData.get("chargeEntry") !== "on") return { data: null, success: true as const };
  const parsed = serviceEntrySchema.safeParse({
    amount: formData.get("entryAmount"),
    dueDate: formData.get("entryDueDate"),
  });
  if (parsed.success) {
    if (parsed.data.dueDate >= firstDueDate) {
      return { fieldErrors: { entryDueDate: entryOverlapMessage }, success: false as const };
    }
    return { data: parsed.data, success: true as const };
  }
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    if (issue.path[0] === "amount") fieldErrors.entryAmount = "Informe o valor da entrada.";
    if (issue.path[0] === "dueDate") fieldErrors.entryDueDate = "Informe o vencimento da entrada.";
  }
  return { fieldErrors, success: false as const };
}

const optionalIdentifierSchema = z.union([z.literal(""), identifierSchema]);

type ActionSupabase = Awaited<ReturnType<typeof requireWorkspaceContext>>["supabase"];

/**
 * Modo do lembrete (uma vez ou a cada N meses) e o novo valor pretendido. As RPCs de aplicar e
 * editar não conhecem essas colunas, então elas vão num update logo depois. Sem lembrete, o
 * valor pretendido é limpo junto.
 */
async function saveAdjustmentPlan(
  supabase: ActionSupabase,
  workspaceId: string,
  serviceId: string,
  values: {
    adjustmentIntervalMonths: number | null;
    adjustmentRepeats: boolean;
    adjustmentTargetPrice: number | null;
  },
) {
  const enabled = values.adjustmentIntervalMonths !== null;
  // Melhor esforço: antes da migration as colunas não existem, e o serviço já foi salvo.
  try {
    await supabase
      .from("client_services")
      .update({
        adjustment_repeats: enabled ? values.adjustmentRepeats : true,
        adjustment_target_price: enabled ? values.adjustmentTargetPrice : null,
      })
      .eq("id", serviceId)
      .eq("workspace_id", workspaceId);
  } catch {
    // O lembrete continua salvo no modo recorrente e com o percentual.
  }
}

function readServiceForm(formData: FormData) {
  return clientServiceSchema.safeParse({
    additionalFee: formData.get("additionalFee"),
    additionalFeeIsRevenue: formData.get("additionalFeeNature") ?? "",
    adjustmentIntervalMonths: formData.get("adjustmentIntervalMonths"),
    adjustmentRate: formData.get("adjustmentRate"),
    adjustmentRepeats: formData.get("adjustmentMode") ?? "",
    adjustmentTargetPrice: formData.get("adjustmentTargetPrice"),
    billingType: formData.get("billingType"),
    description: formData.get("description"),
    discountType: formData.get("discountType"),
    discountValue: formData.get("discountValue"),
    installmentCount: formData.get("installmentCount"),
    listPrice: formData.get("listPrice"),
    mediaBudget: formData.get("mediaBudget"),
    name: formData.get("name"),
    nextDueDate: formData.get("nextDueDate"),
    notes: formData.get("notes"),
    promotionalCycles: formData.get("promotionalCycles"),
    promotionalPrice: formData.get("promotionalPrice"),
    serviceId: formData.get("serviceId"),
    startDate: formData.get("startDate"),
  });
}

/**
 * Aplica um serviço ao cliente devolvendo erro por campo em vez de redirecionar com um
 * status genérico: o formulário continua preenchido e aponta exatamente o que revisar.
 */
export async function applyServiceToClient(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  if (!clientId.success) return actionError("Cliente não identificado. Recarregue a página.");
  const clientEntityId = optionalIdentifierSchema.safeParse(formData.get("clientEntityId") ?? "");
  if (!clientEntityId.success) {
    return actionError("Empresa/marca inválida. Recarregue a página.");
  }

  const values = readServiceForm(formData);
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, serviceLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const entry = readServiceEntry(formData, values.data.nextDueDate);
  if (!entry.success) {
    return rejectSubmission(formData, "Revise a cobrança de entrada.", entry.fieldErrors);
  }

  const { supabase, workspaceId } = await requireWorkspaceContext();
  // Os parâmetros da função aceitam NULL, mas o tipo gerado do Supabase não expressa isso.
  const sqlNullable = <Value>(value: Value | null) => value as Value;
  // A própria RPC confere que a entidade é do cliente, do workspace e está ativa.
  const { data: createdServiceId, error } = await supabase.rpc("apply_service_to_client", {
    p_additional_fee: values.data.additionalFee,
    p_additional_fee_is_revenue: values.data.additionalFeeIsRevenue,
    p_adjustment_interval_months: sqlNullable(values.data.adjustmentIntervalMonths),
    p_adjustment_rate: sqlNullable(values.data.adjustmentRate),
    p_billing_type: values.data.billingType,
    p_client_entity_id: sqlNullable(clientEntityId.data || null),
    p_client_id: clientId.data,
    p_description: values.data.description,
    p_discount_type: values.data.discountType,
    p_discount_value: values.data.discountValue,
    p_installment_count: values.data.installmentCount,
    p_list_price: values.data.listPrice,
    p_media_budget: values.data.mediaBudget,
    p_name: values.data.name,
    p_next_due_date: values.data.nextDueDate,
    p_notes: values.data.notes,
    p_promotional_cycles: sqlNullable(values.data.promotionalCycles),
    p_promotional_price: sqlNullable(values.data.promotionalPrice),
    p_service_id: sqlNullable(values.data.serviceId || null),
    p_start_date: values.data.startDate,
  });
  if (error) return actionError(databaseErrorMessage(error));
  // O serviço já existe: falhar aqui só deixa o lembrete no modo padrão, sem perder nada.
  if (values.data.adjustmentIntervalMonths !== null) {
    await saveAdjustmentPlan(supabase, workspaceId, createdServiceId, values.data);
  }

  // A entrada é cobrança avulsa (sem client_service_id): vinculá-la ao serviço faria a
  // quitação dela avançar a agenda e criar um ciclo a mais. A RPC acima já validou a
  // empresa/marca no cliente. Se a inserção falhar, o serviço já existe: avisa sem
  // devolver o formulário, que reenviado duplicaria o serviço.
  let status = "service-created";
  if (entry.data) {
    const { error: entryError } = await supabase.from("charges").insert({
      client_entity_id: clientEntityId.data || null,
      client_id: clientId.data,
      client_service_id: null,
      company_revenue: entry.data.amount,
      description: `Entrada — ${values.data.name}`.slice(0, 200),
      due_date: entry.data.dueDate,
      notes: "Cobrança de entrada registrada ao aplicar o serviço.",
      status: "pending",
      workspace_id: workspaceId,
    });
    status = entryError ? "service-created-entry-failed" : "service-created-with-entry";
  }

  revalidatePath(`/clientes/${clientId.data}`);
  revalidatePath("/servicos");
  revalidatePath("/cobrancas");
  revalidatePath("/dashboard");
  // A ficha é longa e a cobrança gerada fica em "Cobranças pendentes": a âncora leva direto a
  // ela, em vez de devolver a pessoa ao topo para procurar o que acabou de criar.
  redirect(`/clientes/${clientId.data}?status=${status}#cobrancas-pendentes` as Route);
}

/**
 * Edita um serviço já aplicado. Cobranças pagas nunca são tocadas; as pendentes futuras
 * acompanham o novo valor para que a agenda continue coerente.
 *
 * A reprecificação vive na RPC porque respeitar parcelamento e ciclo promocional exige
 * olhar a posição de cada cobrança — um UPDATE único, como havia aqui antes, jogava o
 * valor cheio em todas as pendentes e triplicava um parcelado ou desfazia a promoção.
 * Serviço e cobranças também passam a mudar na mesma transação.
 */
export async function editClientService(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const serviceId = identifierSchema.safeParse(formData.get("id"));
  if (!clientId.success || !serviceId.success) {
    return actionError("Serviço não identificado. Recarregue a página.");
  }

  const values = readServiceForm(formData);
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, serviceLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }

  const { supabase, workspaceId } = await requireWorkspaceContext();
  // Os parâmetros da função aceitam NULL, mas o tipo gerado do Supabase não expressa isso.
  const sqlNullable = <Value>(value: Value | null) => value as Value;
  const { data, error } = await supabase.rpc("update_client_service", {
    p_additional_fee: values.data.additionalFee,
    p_additional_fee_is_revenue: values.data.additionalFeeIsRevenue,
    p_adjustment_interval_months: sqlNullable(values.data.adjustmentIntervalMonths),
    p_adjustment_rate: sqlNullable(values.data.adjustmentRate),
    p_billing_type: values.data.billingType,
    p_description: values.data.description,
    p_discount_type: values.data.discountType,
    p_discount_value: values.data.discountValue,
    p_list_price: values.data.listPrice,
    p_media_budget: values.data.mediaBudget,
    p_name: values.data.name,
    p_next_due_date: values.data.nextDueDate,
    p_notes: values.data.notes,
    p_promotional_cycles: sqlNullable(values.data.promotionalCycles),
    p_promotional_price: sqlNullable(values.data.promotionalPrice),
    p_service_id: serviceId.data,
  });
  if (error) return actionError(databaseErrorMessage(error));
  if (data === "not_found") return actionError("Serviço não encontrado neste workspace.");

  // O vínculo com o catálogo muda à parte: a RPC não o recebe, e trocá-lo não toca nas
  // cobranças. A FK composta recusa item de outro workspace.
  const relink = await supabase
    .from("client_services")
    .update({ service_id: values.data.serviceId || null })
    .eq("id", serviceId.data)
    .eq("workspace_id", workspaceId);
  if (relink.error) {
    return rejectSubmission(formData, databaseErrorMessage(relink.error), {
      serviceId: databaseErrorMessage(relink.error),
    });
  }

  await saveAdjustmentPlan(supabase, workspaceId, serviceId.data, values.data);

  // As parcelas só mudam em cobrança única e enquanto nenhuma foi paga; a função confere
  // as duas coisas e não faz nada quando a quantidade é a mesma.
  if (values.data.billingType === "single") {
    const installments = await supabase.rpc("set_client_service_installments", {
      p_installment_count: values.data.installmentCount,
      p_service_id: serviceId.data,
    });
    if (installments.error) {
      return rejectSubmission(formData, databaseErrorMessage(installments.error), {
        installmentCount: databaseErrorMessage(installments.error),
      });
    }
    if (installments.data === "locked") {
      return rejectSubmission(
        formData,
        "As parcelas não mudam depois do primeiro pagamento. O restante foi salvo.",
        { installmentCount: "Já existe parcela paga neste serviço." },
      );
    }
  }

  revalidatePath(`/clientes/${clientId.data}`);
  revalidatePath("/cobrancas");
  revalidatePath("/dashboard");
  redirect(`/clientes/${clientId.data}?status=service-updated` as Route);
}

/** Próxima revisão de um reajuste recorrente: o primeiro intervalo que cai depois de hoje. */
function nextAdjustmentAfter(dueOn: string, intervalMonths: number, today: string) {
  // Conta sempre a partir da data original: somar mês a mês faria 31/01 virar 28/02 e ficar no 28.
  for (let step = 1; ; step += 1) {
    const next = addBillingPeriod(dueOn, "monthly", intervalMonths * step);
    if (next > today) return next;
  }
}

/**
 * Marca o reajuste como feito. No lembrete recorrente a data avança um intervalo (ou mais, se
 * ficou atrasado); no único, o lembrete se encerra. A data mostrada na tela vai junto e precisa
 * ser a gravada: um segundo clique não empurra a revisão mais um intervalo.
 */
export async function completeServiceAdjustment(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const serviceId = identifierSchema.safeParse(formData.get("id"));
  const dueOn = z.iso.date().safeParse(formData.get("dueOn"));
  if (!clientId.success) redirect("/clientes?status=error" as Route);
  if (!serviceId.success || !dueOn.success) {
    redirect(`/clientes/${clientId.data}?status=service-error#servicos` as Route);
  }
  const back = (status: string) =>
    redirect(
      `/clientes/${clientId.data}?focus=service-${serviceId.data}&status=${status}#servicos` as Route,
    );

  const context = await requireWorkspaceContext();
  const { data: service, error: readError } = await context.supabase
    .from("client_services")
    .select("adjustment_interval_months, adjustment_repeats")
    .eq("id", serviceId.data)
    .eq("workspace_id", context.workspaceId)
    .eq("next_adjustment_date", dueOn.data)
    .maybeSingle();
  if (readError) return back("service-error");
  const interval = service?.adjustment_interval_months;
  if (!service || !interval) return back("adjustment-stale");

  const repeats = service.adjustment_repeats;
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const { data, error } = await context.supabase
    .from("client_services")
    .update(
      repeats
        ? { next_adjustment_date: nextAdjustmentAfter(dueOn.data, interval, today) }
        : {
            adjustment_interval_months: null,
            adjustment_rate: null,
            adjustment_repeats: true,
            adjustment_target_price: null,
            next_adjustment_date: null,
          },
    )
    .eq("id", serviceId.data)
    .eq("workspace_id", context.workspaceId)
    .eq("next_adjustment_date", dueOn.data)
    .select("id")
    .maybeSingle();
  if (error) return back("service-error");
  revalidatePath(`/clientes/${clientId.data}`);
  revalidatePath("/alertas");
  revalidatePath("/dashboard");
  if (!data) return back("adjustment-stale");
  back(repeats ? "adjustment-advanced" : "adjustment-closed");
}
