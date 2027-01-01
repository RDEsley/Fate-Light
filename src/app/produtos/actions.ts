"use server";

import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { databaseErrorMessage, formErrors } from "@/features/mvp/messages";
import { isoDateInTimeZone } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";
import { identifierSchema, optional } from "@/features/mvp/schemas";
import { productStatuses } from "@/features/products/product";
import { undoToken } from "@/features/undo/token";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { revalidateFinancialSurfaces } from "@/lib/cache/revalidate-financial-surfaces";
import { rejectSubmission, type ActionState } from "@/lib/forms/action-state";
import { withSearch } from "@/lib/navigation/search-params";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida.");
const monthValue = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Escolha o mês.");
const money = z
  .string()
  .trim()
  .transform((value, context) => {
    const cents = persistedToCents(value);
    if (!cents || cents < 0) {
      context.addIssue({ code: "custom", message: "Informe um valor maior que zero." });
      return z.NEVER;
    }
    return cents / 100;
  });

const productSchema = z.object({
  kind: z.enum(["system", "app", "course", "other"]),
  name: z.string().trim().min(2).max(120),
  notes: z.string().trim().max(2000),
  payer: z.union([z.literal(""), z.string().trim().min(2).max(120)]),
  paymentDay: z.union([z.literal(""), z.coerce.number().int().min(1).max(31)]),
  startedOn: z.union([z.literal(""), isoDate]),
  url: z.union([
    z.literal(""),
    z
      .string()
      .trim()
      .max(300)
      .transform((value) => (/^https?:\/\//i.test(value) ? value : `https://${value}`))
      .refine((value) => URL.canParse(value), "Informe um endereço válido."),
  ]),
});

const productLabels = {
  kind: "Tipo",
  name: "Nome do produto",
  payer: "Quem paga",
  paymentDay: "Dia em que costuma pagar",
  startedOn: "Início",
  url: "Link",
};

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function done(path: string, status: string, undo?: string): never {
  redirect(withSearch(path, undo ? { status, undo } : { status }) as Route);
}

function revalidateProduct(id: string) {
  revalidatePath("/produtos");
  revalidatePath(`/produtos/${id}`);
  revalidatePath("/alertas");
}

function readProduct(formData: FormData) {
  return productSchema.safeParse(
    Object.fromEntries(
      Object.keys(productSchema.shape).map((field) => [field, text(formData, field)]),
    ),
  );
}

function productRow(values: z.output<typeof productSchema>) {
  return {
    kind: values.kind,
    name: values.name,
    notes: optional(values.notes),
    payer: optional(values.payer),
    payment_day: values.paymentDay === "" ? null : values.paymentDay,
    started_on: optional(values.startedOn),
    url: optional(values.url),
  };
}

export async function createProduct(_state: ActionState, formData: FormData): Promise<ActionState> {
  const values = readProduct(formData);
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, productLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("own_products")
    .insert({ ...productRow(values.data), workspace_id: workspaceId })
    .select("id")
    .single();
  if (error || !data) return rejectSubmission(formData, databaseErrorMessage(error));
  revalidateProduct(data.id);
  done(`/produtos/${data.id}`, "product-created");
}

export async function updateProduct(_state: ActionState, formData: FormData): Promise<ActionState> {
  const id = identifierSchema.safeParse(formData.get("id"));
  const values = readProduct(formData);
  if (!id.success) return rejectSubmission(formData, "Este produto não está mais na lista.");
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, productLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase
    .from("own_products")
    .update(productRow(values.data))
    .eq("id", id.data)
    .eq("workspace_id", workspaceId)
    .select("id")
    .maybeSingle();
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  if (!data) return rejectSubmission(formData, "Este produto não está mais na lista.");
  revalidateProduct(id.data);
  // O nome aparece nas cobranças, no extrato e no painel.
  revalidateFinancialSurfaces({ includeCharges: true });
  done(`/produtos/${id.data}`, "product-updated");
}

/** Ativo, pausado ou encerrado. Não mexe em dinheiro e pode ser desfeito pelo aviso. */
export async function setProductStatus(formData: FormData) {
  const id = identifierSchema.safeParse(formData.get("id"));
  const status = productStatuses.find(({ value }) => value === formData.get("productStatus"));
  if (!id.success || !status) done("/produtos", "invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: current } = await supabase
    .from("own_products")
    .select("status")
    .eq("id", id.data)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!current) done("/produtos", "error");
  const { error } = await supabase
    .from("own_products")
    .update({ status: status.value })
    .eq("id", id.data)
    .eq("workspace_id", workspaceId);
  if (error) done(`/produtos/${id.data}`, "error");
  revalidateProduct(id.data);
  done(
    `/produtos/${id.data}`,
    "product-status",
    current.status === status.value ? undefined : undoToken("product", id.data, current.status),
  );
}

/** Só o produto sem receita pode ser apagado; com receita, o banco recusa e a saída é encerrar. */
export async function deleteProduct(formData: FormData) {
  const id = identifierSchema.safeParse(formData.get("id"));
  if (!id.success) done("/produtos", "invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase
    .from("own_products")
    .delete()
    .eq("id", id.data)
    .eq("workspace_id", workspaceId);
  if (error) done(`/produtos/${id.data}`, "product-delete-blocked");
  revalidateProduct(id.data);
  done("/produtos", "deleted");
}

const revenueSchema = z.object({
  amount: money,
  month: z.union([z.literal(""), monthValue]),
  notes: z.string().trim().max(5000),
  paidOn: isoDate,
  paymentMethod: z.union([z.literal(""), z.string().trim().min(2).max(80)]),
  productId: identifierSchema,
});

const revenueLabels = {
  amount: "Valor recebido",
  month: "Mês de referência",
  paidOn: "Data do recebimento",
  paymentMethod: "Forma de pagamento",
  productId: "Produto",
};

export async function registerProductRevenue(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = revenueSchema.safeParse({
    amount: text(formData, "amount"),
    month: text(formData, "month"),
    notes: text(formData, "notes"),
    paidOn: text(formData, "paidOn"),
    paymentMethod: text(formData, "paymentMethod"),
    productId: text(formData, "productId"),
  });
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, revenueLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const { supabase, workspaceTimezone } = await requireWorkspaceContext();
  if (values.data.paidOn > isoDateInTimeZone(workspaceTimezone)) {
    const message = "A data do recebimento não pode estar no futuro.";
    return rejectSubmission(formData, message, { paidOn: message });
  }
  const { data, error } = await supabase.rpc("register_product_revenue", {
    p_amount: values.data.amount,
    p_month: values.data.month ? `${values.data.month}-01` : undefined,
    p_notes: optional(values.data.notes) ?? undefined,
    p_paid_on: values.data.paidOn,
    p_payment_method: optional(values.data.paymentMethod) ?? undefined,
    p_product_id: values.data.productId,
  });
  if (error || !data) return rejectSubmission(formData, databaseErrorMessage(error));
  revalidateProduct(values.data.productId);
  revalidateFinancialSurfaces({ includeCharges: true });
  redirect(
    withSearch(`/produtos/${values.data.productId}`, {
      separar: values.data.amount.toFixed(2),
      status: "product-revenue",
    }) as Route,
  );
}

/** "Este mês não teve receita": silencia o lembrete do mês, sem lançar nada. */
export async function skipProductMonth(formData: FormData) {
  const id = identifierSchema.safeParse(formData.get("id"));
  const month = monthValue.safeParse(text(formData, "month"));
  if (!id.success || !month.success) done("/produtos", "invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase
    .from("own_product_skips")
    .insert({ month: `${month.data}-01`, product_id: id.data, workspace_id: workspaceId });
  // Já marcado em outra aba: o pedido está atendido.
  if (error && error.code !== "23505") done(`/produtos/${id.data}`, "error");
  revalidateProduct(id.data);
  done(`/produtos/${id.data}`, "product-skipped", undoToken("product-skip", id.data, month.data));
}

function identifiers(formData: FormData, name: string) {
  return z.array(identifierSchema).max(500).safeParse(formData.getAll(name));
}

/** Liga ou desliga despesas e domínios do produto. As próximas da série herdam o vínculo. */
export async function setProductCosts(formData: FormData) {
  const id = identifierSchema.safeParse(formData.get("id"));
  const expenses = identifiers(formData, "expenseId");
  const domains = identifiers(formData, "domainId");
  if (!id.success || !expenses.success || !domains.success) done("/produtos", "invalid");
  const unlink = formData.get("mode") === "unlink";
  const path = `/produtos/${id.data}`;
  if (!expenses.data.length && !domains.data.length) done(path, "product-nothing-selected");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const value = { product_id: unlink ? null : id.data };
  const results = await Promise.all([
    expenses.data.length
      ? supabase
          .from("expenses")
          .update(value)
          .eq("workspace_id", workspaceId)
          .in("id", expenses.data)
      : null,
    domains.data.length
      ? supabase
          .from("domains")
          .update(value)
          .eq("workspace_id", workspaceId)
          .in("id", domains.data)
      : null,
  ]);
  revalidateProduct(id.data);
  revalidatePath("/despesas");
  revalidatePath("/dominios");
  done(
    path,
    results.some((result) => result?.error)
      ? "error"
      : unlink
        ? "product-costs-unlinked"
        : "product-costs-linked",
  );
}

/** Move para o produto o que foi lançado num cliente que representa a própria empresa. */
export async function moveClientRecordsToProduct(formData: FormData) {
  const productId = identifierSchema.safeParse(formData.get("id"));
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const charges = identifiers(formData, "chargeId");
  const expenses = identifiers(formData, "expenseId");
  if (!productId.success || !clientId.success || !charges.success || !expenses.success) {
    done("/produtos", "invalid");
  }
  const back = `/produtos/${productId.data}/mover?cliente=${clientId.data}`;
  if (!charges.data.length && !expenses.data.length) done(back, "product-nothing-selected");
  const { supabase } = await requireWorkspaceContext();
  const { error } = await supabase.rpc("move_client_records_to_product", {
    p_charge_ids: charges.data,
    p_client_id: clientId.data,
    p_expense_ids: expenses.data,
    p_product_id: productId.data,
  });
  if (error) done(back, "product-move-error");
  revalidateProduct(productId.data);
  revalidateFinancialSurfaces({
    clientId: clientId.data,
    includeCharges: true,
    includeExpenses: true,
  });
  done(`/produtos/${productId.data}`, "product-moved");
}
