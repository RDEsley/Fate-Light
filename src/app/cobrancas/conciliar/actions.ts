"use server";

import type { Route } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";

import { isoDateInTimeZone } from "@/features/mvp/format";
import { MONEY_MAX_CENTS, persistedToCents } from "@/features/mvp/money";
import { paymentMethodOptions } from "@/features/mvp/payment-methods";
import { maxStatementSettlements } from "@/features/reconciliation/match";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { revalidateFinancialSurfaces } from "@/lib/cache/revalidate-financial-surfaces";

const returnTo = "/cobrancas/conciliar";

function statusRedirect(status: string): never {
  redirect(`${returnTo}?status=${status}` as Route);
}

const settlementSchema = z.object({
  amountCents: z.coerce.number().int().min(1).max(MONEY_MAX_CENTS),
  chargeId: z.string().uuid(),
  paidOn: z.string().date(),
  paymentMethod: z
    .string()
    .refine((value) => paymentMethodOptions.some((option) => option.value === value)),
});

/**
 * Dá baixa nas cobranças que a pessoa confirmou na conciliação do extrato. O valor lido do
 * extrato volta junto e precisa ser exatamente o total da cobrança no banco: se ela foi
 * editada depois que a tela abriu, a baixa daquela linha não acontece. Cada baixa passa
 * pela mesma RPC do botão "Receber", então o próximo ciclo do serviço nasce igual.
 */
export async function settleStatementMatches(formData: FormData) {
  const column = (name: string) => formData.getAll(name).map(String);
  const chargeIds = column("chargeId");
  const rows = chargeIds.map((chargeId, index) =>
    settlementSchema.safeParse({
      amountCents: column("amountCents")[index],
      chargeId,
      paidOn: column("paidOn")[index],
      paymentMethod: column("paymentMethod")[index],
    }),
  );
  if (
    !rows.length ||
    rows.length > maxStatementSettlements ||
    rows.some((row) => !row.success) ||
    new Set(chargeIds).size !== chargeIds.length
  ) {
    statusRedirect("reconcile-invalid");
  }
  const settlements = rows.flatMap((row) => (row.success ? [row.data] : []));

  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  // Data futura recusa o lote inteiro antes de qualquer baixa: metade paga seria pior.
  const today = isoDateInTimeZone(workspaceTimezone);
  if (settlements.some((settlement) => settlement.paidOn > today)) {
    statusRedirect("payment-date-invalid");
  }

  const { data: charges, error } = await supabase
    .from("charges")
    .select("id, gross_total, due_date")
    .in(
      "id",
      settlements.map((settlement) => settlement.chargeId),
    )
    .eq("workspace_id", workspaceId)
    .eq("status", "pending");
  if (error) statusRedirect("error");

  const byId = new Map((charges ?? []).map((charge) => [charge.id, charge]));
  // Vencimento mais antigo primeiro: a agenda de cada serviço avança ciclo a ciclo.
  const ordered = [...settlements].sort((a, b) =>
    (byId.get(a.chargeId)?.due_date ?? "").localeCompare(byId.get(b.chargeId)?.due_date ?? ""),
  );

  let settled = 0;
  for (const settlement of ordered) {
    const charge = byId.get(settlement.chargeId);
    if (!charge || persistedToCents(charge.gross_total) !== settlement.amountCents) continue;
    const { error: settleError } = await supabase.rpc("settle_charge_and_schedule_next", {
      p_charge_id: charge.id,
      p_paid_on: settlement.paidOn,
      p_payment_method: settlement.paymentMethod,
    });
    if (!settleError) settled += 1;
  }

  if (settled) revalidateFinancialSurfaces({ includeCharges: true });
  statusRedirect(
    settled === settlements.length
      ? "reconciled"
      : settled
        ? "reconciled-partial"
        : "reconcile-error",
  );
}
