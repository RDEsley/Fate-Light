import { addDays, isoDateOfInstant } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";

/**
 * Produtos próprios (ADR-0043): o que a empresa criou e que rende para ela mesma. A receita é
 * conhecida só quando cai; nada aqui cria cobrança pendente nem entra no total da previsão.
 */

export const productKinds = [
  { label: "Sistema", value: "system" },
  { label: "Aplicativo", value: "app" },
  { label: "Curso", value: "course" },
  { label: "Outro", value: "other" },
] as const;

export const productStatuses = [
  { label: "Ativo", value: "active" },
  { label: "Pausado", value: "paused" },
  { label: "Encerrado", value: "ended" },
] as const;

export type ProductStatus = (typeof productStatuses)[number]["value"];

export function productKindLabel(value: string) {
  return productKinds.find((kind) => kind.value === value)?.label ?? "Outro";
}

export function productStatusLabel(value: string) {
  return productStatuses.find((status) => status.value === value)?.label ?? "Ativo";
}

const monthFormat = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  timeZone: "UTC",
  year: "numeric",
});

/** "março de 2027" a partir do primeiro dia do mês. */
export function monthName(month: string) {
  return monthFormat.format(new Date(`${month}T00:00:00.000Z`));
}

export function monthOf(date: string) {
  return `${date.slice(0, 7)}-01`;
}

export function shiftMonth(month: string, offset: number) {
  const [year = 0, index = 1] = month.split("-").map(Number);
  return new Date(Date.UTC(year, index - 1 + offset, 1)).toISOString().slice(0, 10);
}

/** Dia de pagamento dentro do mês: o dia 31 vira o último dia dos meses mais curtos. */
export function paymentDate(month: string, day: number) {
  const last = addDays(shiftMonth(month, 1), -1);
  const wanted = `${month.slice(0, 8)}${String(day).padStart(2, "0")}`;
  return wanted < last ? wanted : last;
}

export type ProductRevenue = {
  additional_fee: number | string;
  additional_fee_is_revenue: boolean;
  company_revenue: number | string;
  product_month: string | null;
};

export type ProductCost = {
  amount: number | string;
  company_paid_amount: number | string | null;
  paid_at: string | null;
  paid_by_company: boolean;
};

export type ProductMonth = { costCents: number; month: string; revenueCents: number };

function revenueCents(row: ProductRevenue) {
  const fee = row.additional_fee_is_revenue ? (persistedToCents(row.additional_fee) ?? 0) : 0;
  return (persistedToCents(row.company_revenue) ?? 0) + fee;
}

/** A parte que saiu da conta da empresa, como no painel e no extrato (ADR-0041). */
function costCents(row: ProductCost) {
  return persistedToCents(row.company_paid_amount ?? (row.paid_by_company ? row.amount : 0)) ?? 0;
}

/**
 * Receita, custo e resultado do produto. Médias e extremos usam meses já encerrados, a partir do
 * primeiro com receita: o mês corrente ainda não acabou, e antes do começo não havia produto. Mês
 * sem receita no meio do caminho conta como zero; o último mês fechado, só se a pessoa já disse que
 * não houve receita, porque até lá o registro pode estar só atrasado.
 */
export function summarizeProduct(
  revenues: ProductRevenue[],
  costs: ProductCost[],
  today: string,
  timeZone: string,
  skippedMonths: ReadonlySet<string> = new Set(),
  chartMonths = 6,
) {
  const current = monthOf(today);
  const byMonth = new Map<string, ProductMonth>();
  const at = (month: string) => {
    const found = byMonth.get(month) ?? { costCents: 0, month, revenueCents: 0 };
    byMonth.set(month, found);
    return found;
  };
  for (const row of revenues) {
    if (row.product_month) at(row.product_month).revenueCents += revenueCents(row);
  }
  for (const row of costs) {
    if (row.paid_at)
      at(monthOf(isoDateOfInstant(row.paid_at, timeZone))).costCents += costCents(row);
  }

  const first = [...byMonth.values()]
    .filter((entry) => entry.revenueCents > 0)
    .map((entry) => entry.month)
    .sort()[0];
  const closed: ProductMonth[] = [];
  for (let month = first; month && month < current; month = shiftMonth(month, 1)) {
    closed.push(byMonth.get(month) ?? { costCents: 0, month, revenueCents: 0 });
  }
  const last = closed.at(-1);
  if (last && !last.revenueCents && !skippedMonths.has(last.month)) closed.pop();
  const recent = closed.slice(-6);
  const sorted = [...closed].sort((left, right) => left.revenueCents - right.revenueCents);
  const sum = (rows: Iterable<ProductMonth>, key: "costCents" | "revenueCents") =>
    [...rows].reduce((total, row) => total + row[key], 0);
  const totalRevenueCents = sum(byMonth.values(), "revenueCents");
  const totalCostCents = sum(byMonth.values(), "costCents");

  return {
    averageCents: recent.length ? Math.round(sum(recent, "revenueCents") / recent.length) : null,
    averageMonths: recent.length,
    best: sorted.at(-1) ?? null,
    months: Array.from({ length: chartMonths }, (_, index) => {
      const month = shiftMonth(current, index - chartMonths + 1);
      return byMonth.get(month) ?? { costCents: 0, month, revenueCents: 0 };
    }),
    /** Faixa dos últimos meses encerrados, para a estimativa à parte na previsão. */
    range: recent.length
      ? {
          highCents: Math.max(...recent.map((row) => row.revenueCents)),
          lowCents: Math.min(...recent.map((row) => row.revenueCents)),
        }
      : null,
    resultCents: totalRevenueCents - totalCostCents,
    totalCostCents,
    totalRevenueCents,
    // Com um mês só, melhor e pior seriam o mesmo.
    worst: sorted.length > 1 ? (sorted[0] ?? null) : null,
  };
}

export type ReminderProduct = {
  created_at: string;
  id: string;
  payment_day: number | null;
  started_on: string | null;
  status: string;
};

/**
 * Meses que pedem o registro da receita: o corrente, a partir do dia combinado, e o anterior, se
 * ficou para trás. Calculado na leitura (como no ADR-0039): some com o registro ou com "Este mês
 * não teve receita".
 */
export function pendingRevenueMonths(
  product: ReminderProduct,
  settledMonths: ReadonlySet<string>,
  today: string,
  timeZone: string,
) {
  const day = product.payment_day;
  if (product.status !== "active" || !day) return [];
  const start = product.started_on ?? isoDateOfInstant(product.created_at, timeZone);
  const current = monthOf(today);
  return [shiftMonth(current, -1), current]
    .map((month) => ({ dueOn: paymentDate(month, day), month }))
    .filter(({ dueOn, month }) => dueOn <= today && dueOn >= start && !settledMonths.has(month));
}
