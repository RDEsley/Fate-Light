"use server";

import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { databaseErrorMessage, formErrors } from "@/features/mvp/messages";
import { formatCurrency, isoDateInTimeZone } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";
import { identifierSchema } from "@/features/mvp/schemas";
import { paymentDate, monthOf, shiftMonth } from "@/features/products/product";
import { undoToken } from "@/features/undo/token";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { revalidateFinancialSurfaces } from "@/lib/cache/revalidate-financial-surfaces";
import { rejectSubmission, type ActionState } from "@/lib/forms/action-state";
import { withSearch } from "@/lib/navigation/search-params";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida.");

function moneyText(minimumCents: number, message: string) {
  return z
    .string()
    .trim()
    .transform((value, context) => {
      const cents = persistedToCents(value);
      if (cents === null || cents < minimumCents) {
        context.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return cents / 100;
    });
}

const amount = moneyText(1, "Informe um valor maior que zero.");
const amountOrZero = moneyText(0, "Informe o valor. Pode ser zero.");
const optionalAmount = z.union([z.literal("").transform(() => null), amountOrZero]);
const optionalTarget = z.union([z.literal("").transform(() => null), amount]);
const profile = z.enum(["cautious", "balanced", "growth"]);

const labels = {
  amount: "Valor",
  balance: "Saldo devedor",
  checkedOn: "Data do saldo",
  companySpending: "Gasto mensal da empresa",
  dueDay: "Dia do vencimento",
  dueOn: "Vencimento",
  installment: "Parcela",
  monthlyPlan: "Plano do mês",
  name: "Nome",
  personalSpending: "Gasto mensal pessoal",
  profile: "Perfil",
  rate: "Juros ao mês",
  target: "Meta",
  targetDate: "Prazo",
  thirdParty: "Dinheiro de clientes",
};

const sessionLost = "Esta tela ficou desatualizada. Recarregue a página e tente de novo.";

function read<Shape extends z.ZodRawShape>(schema: z.ZodObject<Shape>, formData: FormData) {
  return schema.safeParse(
    Object.fromEntries(
      Object.keys(schema.shape).map((field) => [field, String(formData.get(field) ?? "").trim()]),
    ),
  );
}

function reject(formData: FormData, error: z.ZodError) {
  const { fieldErrors, message } = formErrors(error, labels);
  return rejectSubmission(formData, message, fieldErrors);
}

function done(status: string, undo?: string): never {
  revalidatePath("/financeiro", "layout");
  redirect(withSearch("/financeiro", undo ? { status, undo } : { status }) as Route);
}

/** Respostas das funções do banco: `status` diz o que aconteceu sem virar erro técnico. */
const replySchema = z.object({
  available: z.number().nullish(),
  distribution_id: z.string().optional(),
  status: z.string(),
});

function readReply(data: unknown) {
  const parsed = replySchema.safeParse(data);
  return parsed.success ? parsed.data : { status: "error" };
}

const startSchema = z.object({
  amount: amountOrZero,
  checkedOn: isoDate,
  companySpending: optionalAmount,
  estimatedCompany: optionalAmount,
  estimatedPersonal: optionalAmount,
  personalSpending: optionalAmount,
  profile,
  thirdParty: optionalAmount,
});

/** Valor igual à estimativa continua automático; só o que a pessoa corrigiu fica fixo. */
function override(value: number | null, estimate: number | null) {
  return value === estimate ? null : value;
}

export async function startPlan(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = read(startSchema, formData);
  if (!values.success) return reject(formData, values.error);
  const input = values.data;
  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  if (input.checkedOn > isoDateInTimeZone(workspaceTimezone)) {
    return rejectSubmission(formData, "A data do saldo não pode estar no futuro.", {
      checkedOn: "Escolha hoje ou um dia anterior.",
    });
  }
  if ((input.thirdParty ?? 0) > input.amount) {
    return rejectSubmission(formData, "O dinheiro de clientes não pode passar do saldo.", {
      thirdParty: "Informe no máximo o valor do saldo.",
    });
  }
  const { error } = await supabase.rpc("start_financial_plan", {
    p_amount: input.amount,
    p_checked_on: input.checkedOn,
    p_company_spending: override(input.companySpending, input.estimatedCompany) ?? undefined,
    p_personal_spending: override(input.personalSpending, input.estimatedPersonal) ?? undefined,
    p_profile: input.profile,
    p_third_party: input.thirdParty ?? 0,
    p_workspace_id: workspaceId,
  });
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  revalidatePath("/financeiro", "layout");
  redirect("/financeiro/organizar" as Route);
}

const balanceSchema = startSchema.pick({ amount: true, checkedOn: true, thirdParty: true });

export async function checkBalance(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = read(balanceSchema, formData);
  if (!values.success) return reject(formData, values.error);
  const input = values.data;
  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  if (input.checkedOn > isoDateInTimeZone(workspaceTimezone)) {
    return rejectSubmission(formData, "A data do saldo não pode estar no futuro.", {
      checkedOn: "Escolha hoje ou um dia anterior.",
    });
  }
  if ((input.thirdParty ?? 0) > input.amount) {
    return rejectSubmission(formData, "O dinheiro de clientes não pode passar do saldo.", {
      thirdParty: "Informe no máximo o valor do saldo.",
    });
  }
  const { error } = await supabase.rpc("record_balance_check", {
    p_amount: input.amount,
    p_checked_on: input.checkedOn,
    p_third_party: input.thirdParty ?? 0,
    p_workspace_id: workspaceId,
  });
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  done("balance-checked");
}

const releaseSchema = z.object({ amount, requestId: identifierSchema });

export async function releaseThirdParty(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = read(releaseSchema, formData);
  if (!values.success) return reject(formData, values.error);
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("release_third_party_money", {
    p_amount: values.data.amount,
    p_request_id: values.data.requestId,
    p_workspace_id: workspaceId,
  });
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  const reply = readReply(data);
  if (reply.status !== "released") {
    return rejectSubmission(formData, "O valor passa do dinheiro de clientes que está na conta.", {
      amount: `Há ${formatCurrency(reply.available ?? 0)}.`,
    });
  }
  done("third-party-released");
}

const settingsSchema = startSchema.omit({ amount: true, checkedOn: true, thirdParty: true });

export async function updatePlanSettings(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = read(settingsSchema, formData);
  if (!values.success) return reject(formData, values.error);
  const input = values.data;
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("financial_plans")
    .update({
      company_spending: override(input.companySpending, input.estimatedCompany),
      personal_spending: override(input.personalSpending, input.estimatedPersonal),
      profile: input.profile,
    })
    .eq("workspace_id", workspaceId)
    .select("workspace_id")
    .maybeSingle();
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  if (!data) return rejectSubmission(formData, sessionLost);
  done("plan-updated");
}

const moveSchema = z.object({
  amount,
  destinationId: identifierSchema,
  direction: z.enum(["deposit", "withdraw"]),
  requestId: identifierSchema,
});

/** Guardar ou retirar de um destino. Não é despesa nem receita. */
export async function moveMoney(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = read(moveSchema, formData);
  if (!values.success) return reject(formData, values.error);
  const input = values.data;
  const signed = input.direction === "withdraw" ? -input.amount : input.amount;
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("separate_money", {
    p_items: [{ amount: signed, destination_id: input.destinationId }],
    p_request_id: input.requestId,
    p_workspace_id: workspaceId,
  });
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  const reply = readReply(data);
  if (reply.status === "insufficient") {
    return rejectSubmission(formData, "O valor passa do que está disponível.", {
      amount: `Disponível: ${formatCurrency(Math.max(reply.available ?? 0, 0))}.`,
    });
  }
  if (reply.status === "destination_short") {
    return rejectSubmission(formData, "Não há tudo isso guardado aqui.", {
      amount: "Informe no máximo o valor guardado.",
    });
  }
  if (!reply.distribution_id) return rejectSubmission(formData, sessionLost);
  done(
    input.direction === "withdraw" ? "money-withdrawn" : "money-saved",
    undoToken("separation", reply.distribution_id),
  );
}

const itemsSchema = z
  .array(z.object({ cents: z.number().int().positive(), id: identifierSchema }))
  .min(1)
  .max(100);

export async function confirmDistribution(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const head = read(z.object({ requestId: identifierSchema, total: amount }), formData);
  let raw: unknown = null;
  try {
    raw = JSON.parse(String(formData.get("items") ?? ""));
  } catch {
    // Conteúdo inválido cai na validação abaixo.
  }
  const items = itemsSchema.safeParse(raw);
  if (!head.success || !items.success) {
    return rejectSubmission(formData, "Escolha quanto vai para ao menos um destino.");
  }
  const totalCents = persistedToCents(head.data.total) ?? 0;
  const sum = items.data.reduce((total, item) => total + item.cents, 0);
  if (sum > totalCents) {
    return rejectSubmission(
      formData,
      `Os destinos passam ${formatCurrency((sum - totalCents) / 100)} do valor a separar.`,
    );
  }
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("separate_money", {
    p_items: items.data.map((item) => ({ amount: item.cents / 100, destination_id: item.id })),
    p_request_id: head.data.requestId,
    p_total: head.data.total,
    p_workspace_id: workspaceId,
  });
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  const reply = readReply(data);
  if (reply.status === "insufficient") {
    return rejectSubmission(
      formData,
      `Agora há ${formatCurrency(Math.max(reply.available ?? 0, 0))} disponíveis. Ajuste o valor e confirme de novo.`,
    );
  }
  if (!reply.distribution_id) return rejectSubmission(formData, sessionLost);
  done("money-separated", undoToken("separation", reply.distribution_id));
}

export async function undoDistribution(formData: FormData) {
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!id.success) done("invalid");
  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("undo_money_distribution", {
    p_distribution_id: id.data,
  });
  const reply = readReply(data);
  if (error) done("error");
  if (reply.status === "undone") done("separation-undone");
  done(reply.status === "insufficient" ? "separation-blocked-balance" : "separation-blocked");
}

const destinationSchema = z.object({
  monthlyPlan: optionalAmount,
  name: z.string().min(2).max(60),
  target: optionalTarget,
  targetDate: z.union([z.literal("").transform(() => null), isoDate]),
});

function destinationRow(values: z.output<typeof destinationSchema>) {
  return {
    monthly_plan: values.monthlyPlan,
    name: values.name,
    target_amount: values.target,
    target_date: values.targetDate,
  };
}

export async function createGoal(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = read(destinationSchema.extend({ target: amount }), formData);
  if (!values.success) return reject(formData, values.error);
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase
    .from("money_destinations")
    .insert({ ...destinationRow(values.data), kind: "goal", workspace_id: workspaceId });
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  done("goal-created");
}

export async function updateDestination(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = identifierSchema.safeParse(formData.get("id"));
  const values = read(destinationSchema, formData);
  if (!values.success) return reject(formData, values.error);
  if (formData.get("kind") === "goal" && values.data.target === null) {
    return rejectSubmission(formData, "Informe a meta do objetivo.", {
      target: "Informe um valor maior que zero.",
    });
  }
  if (!id.success) return rejectSubmission(formData, sessionLost);
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("money_destinations")
    .update(destinationRow(values.data))
    .eq("id", id.data)
    .eq("workspace_id", workspaceId)
    .select("id")
    .maybeSingle();
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  if (!data) return rejectSubmission(formData, sessionLost);
  done("destination-updated");
}

/** Desativar só vale com o destino vazio; o banco recusa o contrário. */
export async function setDestinationActive(formData: FormData) {
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!id.success) done("invalid");
  const active = formData.get("active") === "true";
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("money_destinations")
    .update({ active })
    .eq("id", id.data)
    .eq("workspace_id", workspaceId)
    .select("id")
    .maybeSingle();
  if (error || !data) done("destination-blocked");
  done(
    active ? "destination-activated" : "destination-deactivated",
    undoToken("destination", id.data, active ? "active" : "inactive"),
  );
}

const debtSchema = z.object({
  balance: amount,
  dueDay: z.coerce.number("Informe o dia.").int().min(1, "Informe um dia de 1 a 31.").max(31),
  installment: amount,
  name: z.string().min(2).max(120),
  rate: z.union([
    z.literal("").transform(() => 0),
    z.coerce.number().min(0).max(100, "Informe no máximo 100%."),
  ]),
});

function debtRow(values: z.output<typeof debtSchema>) {
  return {
    balance: values.balance,
    due_day: values.dueDay,
    installment: values.installment,
    monthly_rate: values.rate,
    name: values.name,
  };
}

/** Primeiro vencimento a partir de hoje, no dia da dívida. */
function nextDueOn(today: string, dueDay: number) {
  const thisMonth = paymentDate(monthOf(today), dueDay);
  return thisMonth >= today ? thisMonth : paymentDate(shiftMonth(monthOf(today), 1), dueDay);
}

export async function createDebt(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = read(debtSchema, formData);
  if (!values.success) return reject(formData, values.error);
  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("debts")
    .insert({
      ...debtRow(values.data),
      initial_balance: values.data.balance,
      workspace_id: workspaceId,
    })
    .select("id")
    .single();
  if (error || !data) return rejectSubmission(formData, databaseErrorMessage(error));
  if (formData.get("createExpense") !== "on") done("debt-created");
  const { error: expenseError } = await supabase.rpc("create_debt_expense", {
    p_amount: values.data.installment,
    p_debt_id: data.id,
    p_due_date: nextDueOn(isoDateInTimeZone(workspaceTimezone), values.data.dueDay),
    p_recurring: true,
  });
  revalidateFinancialSurfaces({ includeExpenses: true });
  done(expenseError ? "debt-created-stale" : "debt-created");
}

export async function updateDebt(_state: ActionState, formData: FormData): Promise<ActionState> {
  const id = identifierSchema.safeParse(formData.get("id"));
  const values = read(debtSchema.extend({ balance: amountOrZero }), formData);
  if (!values.success) return reject(formData, values.error);
  if (!id.success) return rejectSubmission(formData, sessionLost);
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("debts")
    .update(debtRow(values.data))
    .eq("id", id.data)
    .eq("workspace_id", workspaceId)
    .select("id")
    .maybeSingle();
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  if (!data) return rejectSubmission(formData, sessionLost);
  done("debt-updated");
}

/** As despesas ligadas continuam em Despesas, sem o vínculo. */
export async function deleteDebt(formData: FormData) {
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!id.success) done("invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase
    .from("debts")
    .delete()
    .eq("id", id.data)
    .eq("workspace_id", workspaceId);
  done(error ? "error" : "debt-deleted");
}

const debtExpenseSchema = z.object({ amount, debtId: identifierSchema, dueOn: isoDate });

/** Parcela mensal ou pagamento extra: nasce pendente e é pago como qualquer despesa. */
export async function createDebtExpense(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = read(debtExpenseSchema, formData);
  if (!values.success) return reject(formData, values.error);
  const { supabase } = await requireWorkspaceContext();
  const { data, error } = await supabase.rpc("create_debt_expense", {
    p_amount: values.data.amount,
    p_debt_id: values.data.debtId,
    p_due_date: values.data.dueOn,
    p_recurring: formData.get("recurring") === "true",
  });
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  if (readReply(data).status === "exists") {
    return rejectSubmission(formData, "A parcela mensal desta dívida já está em Despesas.");
  }
  revalidateFinancialSurfaces({ includeExpenses: true });
  done("debt-expense-created");
}
