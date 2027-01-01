import "server-only";

import type { Route } from "next";

import type { AttentionItem } from "@/features/alerts/attention";
import { formatDatePtBr } from "@/features/mvp/format";
import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { monthName, monthOf, pendingRevenueMonths, shiftMonth, summarizeProduct } from "./product";

type Context = Awaited<ReturnType<typeof requireWorkspaceContext>>;

export const productColumns =
  "id, name, kind, url, status, started_on, payment_day, payer, notes, created_at";

/** Receitas e custos pagos de todos os produtos, para a lista e a estimativa da previsão. */
export async function loadProductSummaries(context: Context, today: string) {
  const [products, revenues, costs, skips] = await Promise.all([
    context.supabase
      .from("own_products")
      .select(productColumns)
      .eq("workspace_id", context.workspaceId)
      .order("name"),
    fetchAllRows((from, to) =>
      context.supabase
        .from("charges")
        .select(
          "id, product_id, product_month, company_revenue, additional_fee, additional_fee_is_revenue",
        )
        .eq("workspace_id", context.workspaceId)
        .not("product_id", "is", null)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      context.supabase
        .from("expenses")
        .select("id, product_id, amount, company_paid_amount, paid_at, paid_by_company")
        .eq("workspace_id", context.workspaceId)
        .eq("status", "paid")
        .not("product_id", "is", null)
        .order("id")
        .range(from, to),
    ),
    context.supabase
      .from("own_product_skips")
      .select("product_id, month")
      .eq("workspace_id", context.workspaceId),
  ]);
  return {
    error: products.error ?? revenues.error ?? costs.error ?? null,
    products: (products.data ?? []).map((product) => ({
      ...product,
      summary: summarizeProduct(
        (revenues.data ?? []).filter((row) => row.product_id === product.id),
        (costs.data ?? []).filter((row) => row.product_id === product.id),
        today,
        context.workspaceTimezone,
        new Set(
          (skips.data ?? []).filter((row) => row.product_id === product.id).map((row) => row.month),
        ),
      ),
    })),
  };
}

/** Faixa somada dos produtos ativos: aparece ao lado da previsão, nunca dentro do total. */
export async function loadVariableRevenue(context: Context, today: string) {
  const { products } = await loadProductSummaries(context, today);
  const ranges = products
    .filter((product) => product.status === "active")
    .flatMap((product) => (product.summary.range ? [product.summary.range] : []));
  if (!ranges.length) return null;
  return {
    highCents: ranges.reduce((total, range) => total + range.highCents, 0),
    lowCents: ranges.reduce((total, range) => total + range.lowCents, 0),
  };
}

/** Lembretes sem valor: "Registrar a receita de março de 2027 do Sistema X". */
export async function loadRevenueReminderItems(
  context: Context,
  today: string,
): Promise<AttentionItem[]> {
  const { data: products } = await context.supabase
    .from("own_products")
    .select("id, name, status, payment_day, started_on, created_at")
    .eq("workspace_id", context.workspaceId)
    .eq("status", "active")
    .not("payment_day", "is", null);
  if (!products?.length) return [];
  const since = shiftMonth(monthOf(today), -1);
  const [{ data: revenues }, { data: skips }] = await Promise.all([
    context.supabase
      .from("charges")
      .select("product_id, product_month")
      .eq("workspace_id", context.workspaceId)
      .not("product_id", "is", null)
      .gte("product_month", since),
    context.supabase
      .from("own_product_skips")
      .select("product_id, month")
      .eq("workspace_id", context.workspaceId)
      .gte("month", since),
  ]);
  return products.flatMap((product) => {
    const settled = new Set([
      ...(revenues ?? []).flatMap((row) =>
        row.product_id === product.id && row.product_month ? [row.product_month] : [],
      ),
      ...(skips ?? []).flatMap((row) => (row.product_id === product.id ? [row.month] : [])),
    ]);
    return pendingRevenueMonths(product, settled, today, context.workspaceTimezone).map(
      ({ dueOn, month }): AttentionItem => ({
        date: dueOn,
        href: `/produtos/${product.id}?mes=${month.slice(0, 7)}#registrar` as Route,
        id: `product-${product.id}-${month}`,
        meta: `${product.name} · esperado em ${formatDatePtBr(dueOn)}`,
        owner: product.name,
        severity: "warning",
        source: "product",
        subject: `Registrar a receita de ${monthName(month)}`,
        title: `Registrar a receita de ${monthName(month)}: ${product.name}`,
      }),
    );
  });
}
