import { addDays, monthBounds } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";
import {
  type BillingFrequency,
  addBillingPeriod,
  billingFrequencyValues,
} from "@/features/mvp/recurrence";
import { ownRevenueCents } from "@/features/mvp/schemas";

type Amount = number | string | null | undefined;

export type ForecastCharge = {
  additional_fee: Amount;
  additional_fee_is_revenue: boolean | null;
  billing_day: number | null;
  client_service_id: string | null;
  client_services: { status: string } | null;
  company_revenue: Amount;
  due_date: string | null;
};

export type ForecastExpense = {
  amount: Amount;
  billing_day: number | null;
  due_date: string;
  recurrence_active: boolean;
  recurrence_frequency: string | null;
  recurrence_group_id: string | null;
  status: string;
};

export type ForecastService = {
  additional_fee: Amount;
  additional_fee_is_revenue: boolean;
  billing_type: string;
  client_id: string;
  clients: { commercial_status: string } | null;
  company_revenue: Amount;
  id: string;
  next_due_date: string | null;
  promotional_cycles: number | null;
  promotional_cycles_used: number;
  promotional_price: Amount;
  status: string;
};

export type ForecastMonth = {
  /** Primeiro dia do mês, `YYYY-MM-01`. */
  month: string;
  /** Receita própria das cobranças já lançadas que vencem no mês. */
  receivableCents: number;
  /** Receita própria dos ciclos que os serviços ativos ainda vão gerar no mês. */
  projectedRevenueCents: number;
  /** Despesas a pagar já lançadas que vencem no mês. */
  payableCents: number;
  /** Ocorrências das despesas recorrentes que a série ainda vai lançar no mês. */
  projectedExpenseCents: number;
  inCents: number;
  outCents: number;
  balanceCents: number;
};

export type CashForecast = {
  months: ForecastMonth[];
  /** O que já venceu e não entrou na projeção: atraso não é previsão de caixa. */
  overdue: { inCents: number; outCents: number };
  /** Cobranças pendentes sem data prevista (ADR-0032): sem mês, ficam de fora. */
  undatedInCents: number;
  /**
   * Clientes com serviço recorrente ativo sem nenhuma cobrança pendente. Um serviço assim parou
   * de faturar (a ficha pede "Gerar próxima cobrança"), então não entra na projeção.
   */
  stalledServiceClientIds: string[];
};

const monthlyFrequencies = new Set<BillingFrequency>([
  "monthly",
  "bimonthly",
  "quarterly",
  "semiannual",
  "annual",
]);

function isFrequency(value: string): value is BillingFrequency {
  return (billingFrequencyValues as readonly string[]).includes(value);
}

function lastDayOfMonth(date: string) {
  return monthBounds(new Date(`${date}T00:00:00.000Z`)).end;
}

/**
 * Data do passo `steps` de uma série a partir de `anchor`. Nas frequências mensais o dia volta ao
 * dia da série quando o mês o tem (ADR-0027): 31/01 → 28/02 → 31/03, e não 28/03.
 */
export function seriesDate(
  anchor: string,
  frequency: BillingFrequency,
  steps: number,
  billingDay: number | null,
) {
  const date = addBillingPeriod(anchor, frequency, steps);
  if (!billingDay || !monthlyFrequencies.has(frequency)) return date;
  const lastDay = Number(lastDayOfMonth(date).slice(8, 10));
  const day = Math.min(billingDay, lastDay);
  return `${date.slice(0, 8)}${String(day).padStart(2, "0")}`;
}

/** Os meses da projeção: o restante do mês atual e os seguintes. */
export function forecastMonths(today: string, count: number) {
  const months: { end: string; start: string }[] = [];
  let start = `${today.slice(0, 8)}01`;
  for (let index = 0; index < count; index += 1) {
    const end = lastDayOfMonth(start);
    months.push({ end, start });
    start = addDays(end, 1);
  }
  return months;
}

/**
 * Previsão de caixa dos próximos meses, só de leitura: nada aqui é gravado. A ADR-0028 mantém uma
 * cobrança pendente por serviço, então os ciclos seguintes são calculados, não lançados
 * (ADR-0035).
 *
 * - Entra: receita própria das cobranças pendentes que vencem no mês, mais os ciclos futuros dos
 *   serviços recorrentes ativos. Verba de mídia e repasse ficam de fora, como no resultado do
 *   painel (ADR-0001 e ADR-0018).
 * - Sai: despesas a pagar que vencem no mês, mais as ocorrências futuras das séries recorrentes ativas.
 * - Serviço pausado, encerrado ou de cliente em lista negra/arquivado não projeta ciclo, igual ao
 *   banco (`private.insert_service_cycle`); a cobrança pendente de serviço pausado também fica de
 *   fora, como em Alertas (ADR-0015).
 * - Projeção começa hoje: ciclo calculado para uma data passada não é contado, porque o sistema só
 *   o lança depois que o atrasado for pago.
 */
export function cashForecast({
  charges,
  expenses,
  monthCount = 3,
  services,
  today,
}: {
  charges: ForecastCharge[];
  expenses: ForecastExpense[];
  monthCount?: number;
  services: ForecastService[];
  today: string;
}): CashForecast {
  const months = forecastMonths(today, monthCount).map((bounds) => ({
    ...bounds,
    payableCents: 0,
    projectedExpenseCents: 0,
    projectedRevenueCents: 0,
    receivableCents: 0,
  }));
  const horizonEnd = months.at(-1)?.end ?? today;
  const monthOf = (date: string) =>
    date >= today ? months.find((month) => date >= month.start && date <= month.end) : undefined;
  const overdue = { inCents: 0, outCents: 0 };
  let undatedInCents = 0;
  const stalledServiceClientIds: string[] = [];

  // Data e dia da série das pendentes de cada serviço: a projeção não conta duas vezes o ciclo
  // que já existe como cobrança.
  const pendingByService = new Map<string, { billingDay: number | null; dates: Set<string> }>();
  for (const charge of charges) {
    if (charge.client_service_id) {
      const entry = pendingByService.get(charge.client_service_id) ?? {
        billingDay: null,
        dates: new Set<string>(),
      };
      if (charge.due_date) entry.dates.add(charge.due_date);
      entry.billingDay ??= charge.billing_day;
      pendingByService.set(charge.client_service_id, entry);
    }
    if (charge.client_services?.status === "paused") continue;
    const cents = ownRevenueCents({
      additional_fee: charge.additional_fee ?? null,
      additional_fee_is_revenue: charge.additional_fee_is_revenue,
      company_revenue: charge.company_revenue ?? null,
    });
    if (!charge.due_date) {
      undatedInCents += cents;
    } else if (charge.due_date < today) {
      overdue.inCents += cents;
    } else {
      const month = monthOf(charge.due_date);
      if (month) month.receivableCents += cents;
    }
  }

  for (const service of services) {
    const frequency = service.billing_type;
    if (
      service.status !== "active" ||
      frequency === "single" ||
      !isFrequency(frequency) ||
      !service.next_due_date ||
      service.clients?.commercial_status === "blacklist" ||
      service.clients?.commercial_status === "archived"
    ) {
      continue;
    }
    const pending = pendingByService.get(service.id);
    // Sem pendente, o próximo ciclo só nasce quando alguém gera a cobrança na ficha: projetar
    // receita aqui prometeria um dinheiro que o sistema não vai cobrar.
    if (!pending) {
      stalledServiceClientIds.push(service.client_id);
      continue;
    }
    const base = persistedToCents(service.company_revenue) ?? 0;
    const promotional = persistedToCents(service.promotional_price);
    const fee = service.additional_fee_is_revenue
      ? (persistedToCents(service.additional_fee) ?? 0)
      : 0;
    // O passo 0 é o "próximo vencimento", ciclo de número `promotional_cycles_used + 1`.
    for (let step = 0; step < 400; step += 1) {
      const date = seriesDate(service.next_due_date, frequency, step, pending.billingDay);
      if (date > horizonEnd) break;
      if (pending.dates.has(date)) continue;
      const month = monthOf(date);
      if (!month) continue;
      const inPromotion =
        promotional !== null &&
        service.promotional_cycles !== null &&
        service.promotional_cycles_used + step < service.promotional_cycles;
      month.projectedRevenueCents += (inPromotion ? promotional : base) + fee;
    }
  }

  // Série mensal ativa: a próxima ocorrência nasce da mais recente, com o valor dela.
  const latestBySeries = new Map<string, ForecastExpense>();
  for (const expense of expenses) {
    if (expense.status === "pending") {
      const cents = persistedToCents(expense.amount) ?? 0;
      if (expense.due_date < today) {
        overdue.outCents += cents;
      } else {
        const month = monthOf(expense.due_date);
        if (month) month.payableCents += cents;
      }
    }
    if (
      expense.recurrence_group_id &&
      expense.recurrence_active &&
      expense.recurrence_frequency &&
      monthlyFrequencies.has(expense.recurrence_frequency as BillingFrequency)
    ) {
      const latest = latestBySeries.get(expense.recurrence_group_id);
      if (!latest || expense.due_date > latest.due_date) {
        latestBySeries.set(expense.recurrence_group_id, expense);
      }
    }
  }
  for (const latest of latestBySeries.values()) {
    const cents = persistedToCents(latest.amount) ?? 0;
    for (let step = 1; step < 400; step += 1) {
      const date = seriesDate(
        latest.due_date,
        latest.recurrence_frequency as BillingFrequency,
        step,
        latest.billing_day,
      );
      if (date > horizonEnd) break;
      const month = monthOf(date);
      if (month) month.projectedExpenseCents += cents;
    }
  }

  return {
    months: months.map((month) => {
      const inCents = month.receivableCents + month.projectedRevenueCents;
      const outCents = month.payableCents + month.projectedExpenseCents;
      return {
        balanceCents: inCents - outCents,
        inCents,
        month: month.start,
        outCents,
        payableCents: month.payableCents,
        projectedExpenseCents: month.projectedExpenseCents,
        projectedRevenueCents: month.projectedRevenueCents,
        receivableCents: month.receivableCents,
      };
    }),
    overdue,
    stalledServiceClientIds,
    undatedInCents,
  };
}
