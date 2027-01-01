import "server-only";

import { addDays, daysBetween, isoDateOfInstant } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";
import { monthOf, shiftMonth } from "@/features/products/product";
import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { estimateRevenue, estimateSpending, type MonthAmount } from "./history";
import type { DestinationKind, PlanInput } from "./recommend";
import { isPlanningProfile, planningRules } from "./rules";

type Context = Awaited<ReturnType<typeof requireWorkspaceContext>>;

const cents = (value: number | string | null | undefined) => persistedToCents(value) ?? 0;

type CompanyPaid = {
  amount: number | string;
  company_paid_amount: number | string | null;
  paid_by_company: boolean;
};

/** A parte que sai da conta da empresa, pela mesma regra do banco (ADR-0041). */
const companyCents = (row: CompanyPaid) =>
  cents(row.company_paid_amount ?? (row.paid_by_company ? row.amount : 0));

const revenueCents = (row: {
  additional_fee: number | string;
  additional_fee_is_revenue: boolean;
  company_revenue: number | string;
}) => cents(row.company_revenue) + (row.additional_fee_is_revenue ? cents(row.additional_fee) : 0);

export type PlanningBill = {
  amount: number;
  cents: number;
  companyPaid: boolean;
  description: string;
  dueOn: string;
  id: string;
  recurring: boolean;
};

/** Gasto e receita dos últimos meses completos; serve ao começo e ao uso do planejamento. */
async function loadHistory(context: Context, today: string) {
  const current = monthOf(today);
  const first = shiftMonth(current, -planningRules.historyMonths);
  const since = `${addDays(first, -1)}T00:00:00.000Z`;
  const months = Array.from({ length: planningRules.historyMonths }, (_, index) =>
    shiftMonth(first, index).slice(0, 7),
  );
  const [expenses, charges] = await Promise.all([
    fetchAllRows((from, to) =>
      context.supabase
        .from("expenses")
        .select("id, amount, company_paid_amount, paid_by_company, paid_at, expense_scope")
        .eq("workspace_id", context.workspaceId)
        .eq("status", "paid")
        .gte("paid_at", since)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      context.supabase
        .from("charges")
        .select("id, company_revenue, additional_fee, additional_fee_is_revenue, paid_at")
        .eq("workspace_id", context.workspaceId)
        .eq("status", "paid")
        .gte("paid_at", since)
        .order("id")
        .range(from, to),
    ),
  ]);
  const monthKey = (paidAt: string | null) =>
    paidAt ? isoDateOfInstant(paidAt, context.workspaceTimezone).slice(0, 7) : "";
  // Despesa de terceiro volta para a empresa: não faz parte do custo do mês.
  const spending = (scope: string): MonthAmount[] =>
    expenses.data
      .filter((row) => row.expense_scope === scope)
      .map((row) => ({ cents: companyCents(row), month: monthKey(row.paid_at) }));
  const thisMonth = current.slice(0, 7);
  return {
    company: estimateSpending(spending("company"), months),
    error: expenses.error ?? charges.error,
    paidThisMonthCents: expenses.data
      .filter((row) => monthKey(row.paid_at) === thisMonth && row.expense_scope !== "third_party")
      .reduce((total, row) => total + companyCents(row), 0),
    personal: estimateSpending(spending("personal"), months),
    revenue: estimateRevenue(
      charges.data.map((row) => ({ cents: revenueCents(row), month: monthKey(row.paid_at) })),
      months,
    ),
  };
}

async function loadBills(context: Context, today: string) {
  const horizon = addDays(today, planningRules.billsHorizonDays);
  const [expenses, charges] = await Promise.all([
    fetchAllRows((from, to) =>
      context.supabase
        .from("expenses")
        .select(
          "id, description, amount, company_paid_amount, paid_by_company, due_date, recurrence_active, debt_id",
        )
        .eq("workspace_id", context.workspaceId)
        .eq("status", "pending")
        .order("due_date")
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      context.supabase
        .from("charges")
        .select("id, company_revenue, additional_fee, additional_fee_is_revenue, due_date")
        .eq("workspace_id", context.workspaceId)
        .eq("status", "pending")
        .lte("due_date", horizon)
        .order("id")
        .range(from, to),
    ),
  ]);
  const pending = expenses.data.map((row) => ({
    amount: Number(row.amount),
    cents: companyCents(row),
    companyPaid: row.paid_by_company,
    debtId: row.debt_id,
    description: row.description,
    dueOn: row.due_date,
    id: row.id,
    recurring: row.recurrence_active,
  }));
  return {
    bills: pending.filter((bill) => bill.dueOn <= horizon),
    error: expenses.error ?? charges.error,
    pending,
    receivableCents: charges.data.reduce((total, row) => total + revenueCents(row), 0),
  };
}

export type PlanningData = Awaited<ReturnType<typeof loadPlanning>>;

export async function loadPlanning(context: Context, today: string) {
  const [plan, position, destinations, debts, distributions, monthMoves, history, open] =
    await Promise.all([
      context.supabase
        .from("financial_plans")
        .select("profile, company_spending, personal_spending")
        .eq("workspace_id", context.workspaceId)
        .maybeSingle(),
      context.supabase.rpc("financial_position", { p_workspace_id: context.workspaceId }),
      context.supabase
        .from("money_destinations")
        .select(
          "id, kind, name, balance, target_amount, target_date, monthly_plan, active, created_at",
        )
        .eq("workspace_id", context.workspaceId)
        .order("created_at")
        .order("id"),
      context.supabase
        .from("debts")
        .select("id, name, initial_balance, balance, monthly_rate, installment, due_day")
        .eq("workspace_id", context.workspaceId)
        .order("name"),
      context.supabase
        .from("money_distributions")
        .select("id, kind, total, created_at, undone_at")
        .eq("workspace_id", context.workspaceId)
        .order("created_at", { ascending: false })
        .limit(10),
      fetchAllRows((from, to) =>
        context.supabase
          .from("money_movements")
          .select("id, destination_id, distribution_id, amount, created_at")
          .eq("workspace_id", context.workspaceId)
          .gte("created_at", `${addDays(monthOf(today), -1)}T00:00:00.000Z`)
          .order("id")
          .range(from, to),
      ),
      loadHistory(context, today),
      loadBills(context, today),
    ]);
  const recentIds = (distributions.data ?? []).map((item) => item.id);
  const recentMoves = recentIds.length
    ? await context.supabase
        .from("money_movements")
        .select("id, destination_id, distribution_id, amount")
        .eq("workspace_id", context.workspaceId)
        .in("distribution_id", recentIds)
    : { data: [], error: null };
  // Separação desfeita este mês e fora das 10 recentes ainda precisa sair da conta do mês.
  const undone = await context.supabase
    .from("money_distributions")
    .select("id")
    .eq("workspace_id", context.workspaceId)
    .not("undone_at", "is", null)
    .gte("created_at", `${addDays(monthOf(today), -1)}T00:00:00.000Z`);

  const error =
    plan.error ??
    position.error ??
    destinations.error ??
    debts.error ??
    distributions.error ??
    recentMoves.error ??
    undone.error ??
    monthMoves.error ??
    history.error ??
    open.error ??
    null;

  const undoneIds = new Set((undone.data ?? []).map((item) => item.id));
  const thisMonth = today.slice(0, 7);
  const savedThisMonth = new Map<string, number>();
  for (const move of monthMoves.data) {
    if (!move.distribution_id || undoneIds.has(move.distribution_id)) continue;
    if (isoDateOfInstant(move.created_at, context.workspaceTimezone).slice(0, 7) !== thisMonth) {
      continue;
    }
    savedThisMonth.set(
      move.destination_id,
      (savedThisMonth.get(move.destination_id) ?? 0) + cents(move.amount),
    );
  }

  const order: DestinationKind[] = ["bills", "living", "reserve", "investment", "goal"];
  const allDestinations = (destinations.data ?? [])
    .map((row) => ({
      active: row.active,
      heldCents: cents(row.balance),
      id: row.id,
      kind: row.kind as DestinationKind,
      monthlyPlanCents: persistedToCents(row.monthly_plan),
      name: row.name,
      savedThisMonthCents: savedThisMonth.get(row.id) ?? 0,
      targetCents: persistedToCents(row.target_amount),
      targetDate: row.target_date,
      targetMonths: row.target_date
        ? Math.max(Math.ceil(daysBetween(today, row.target_date) / 30), 1)
        : null,
    }))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));

  const allDebts = (debts.data ?? []).map((row) => {
    const linked = open.pending.filter((bill) => bill.debtId === row.id);
    return {
      balanceCents: cents(row.balance),
      dueDay: row.due_day,
      id: row.id,
      initialCents: cents(row.initial_balance),
      installmentCents: cents(row.installment),
      name: row.name,
      nextDueOn: linked[0]?.dueOn ?? null,
      /** Há parcela mensal em Despesas; sem ela, a dívida não entra sozinha nas contas. */
      linked: linked.some((bill) => bill.recurring),
      rate: Math.round(Number(row.monthly_rate) * 1_000),
    };
  });

  const overrideCompany = persistedToCents(plan.data?.company_spending);
  const overridePersonal = persistedToCents(plan.data?.personal_spending);
  const companyCentsMonth = overrideCompany ?? history.company.typicalCents;
  const personalCentsMonth = overridePersonal ?? history.personal.typicalCents;
  const spendingCents =
    companyCentsMonth === null && personalCentsMonth === null
      ? null
      : (companyCentsMonth ?? 0) + (personalCentsMonth ?? 0);

  // Parcela sem despesa ligada também é conta do período; com despesa, ela já está na lista.
  const unlinkedCents = allDebts
    .filter((debt) => !debt.linked && debt.balanceCents > 0)
    .reduce((total, debt) => total + Math.min(debt.installmentCents, debt.balanceCents), 0);
  const overdueCents = open.bills
    .filter((bill) => bill.dueOn < today)
    .reduce((total, bill) => total + bill.cents, 0);
  const row = position.data?.[0];

  const input: PlanInput = {
    amountCents: Math.max(cents(row?.available), 0),
    billsCents: open.bills.reduce((total, bill) => total + bill.cents, 0) + unlinkedCents,
    debts: allDebts,
    destinations: allDestinations,
    overdueCents,
    profile: isPlanningProfile(plan.data?.profile) ? plan.data.profile : "balanced",
    spendingCents,
    variableRevenue: history.revenue.variable,
    weakRevenueCents: history.revenue.weakCents,
  };

  const moves = recentMoves.data ?? [];
  const names = new Map(allDestinations.map((item) => [item.id, item.name]));
  return {
    bills: open.bills as PlanningBill[],
    debts: allDebts,
    destinations: allDestinations,
    distributions: (distributions.data ?? []).map((item) => ({
      createdAt: item.created_at,
      id: item.id,
      items: moves
        .filter((move) => move.distribution_id === item.id)
        .map((move) => ({
          cents: cents(move.amount),
          name: names.get(move.destination_id) ?? "Destino",
        })),
      kind: item.kind,
      totalCents: cents(item.total),
      undone: Boolean(item.undone_at),
    })),
    error,
    history,
    input,
    overrides: { companyCents: overrideCompany, personalCents: overridePersonal },
    position: row
      ? {
          availableCents: cents(row.available),
          balanceCents: cents(row.balance),
          checkedCents: cents(row.checked_amount),
          checkedOn: row.checked_on,
          paidCents: cents(row.paid),
          receivedCents: cents(row.received),
          releasedCents: cents(row.released),
          separatedCents: cents(row.separated),
          thirdPartyCents: cents(row.third_party),
        }
      : null,
    receivableCents: open.receivableCents,
    started: Boolean(plan.data),
  };
}
