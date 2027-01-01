import { expenseCategoryLabel } from "@/features/mvp/expense-categories";
import { isoDateOfInstant } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";
import { outsideSourceLabel, type OutsideSource } from "@/features/mvp/payment-source";

/**
 * Extrato da empresa (ADR-0041): cada real que entrou ou saiu no período, de onde veio e para
 * onde foi. O saldo segue a mesma regra do painel — receita própria recebida menos o que saiu da
 * conta da empresa (ADR-0001, ADR-0018, ADR-0037) — então o resultado daqui é sempre igual ao
 * do cartão que trouxe a pessoa até aqui.
 *
 * Duas movimentações aparecem sem mexer no saldo, para a rastreabilidade ser completa:
 * - verba de mídia e repasse recebidos junto da cobrança (dinheiro de terceiros que passou);
 * - o que foi pago por fora (dinheiro pessoal, empréstimo ou outra pessoa).
 */

export type StatementCharge = {
  additional_fee: number | string | null;
  additional_fee_is_revenue: boolean | null;
  client_id: string | null;
  clients: { name: string | null } | null;
  company_revenue: number | string | null;
  description: string;
  id: string;
  media_budget: number | string | null;
  /** Receita de produto próprio (ADR-0043): o produto ocupa o lugar do cliente. */
  own_products?: { name: string | null } | null;
  paid_at: string | null;
  payment_method: string | null;
};

export type StatementExpense = {
  amount: number | string;
  category: string;
  clients: { name: string | null } | null;
  company_paid_amount: number | string | null;
  description: string;
  expense_scope: string;
  id: string;
  outside_payer: string | null;
  outside_source: string | null;
  paid_at: string | null;
  paid_by_company: boolean;
  payment_method: string | null;
};

export type StatementKind = "expense" | "income" | "outside" | "passthrough";

export type StatementEntry = {
  /** Centavos, sempre positivos; o sinal vem do tipo. */
  cents: number;
  date: string;
  /** Para agrupar por cliente ou categoria nos números do período. */
  group: string;
  href: string;
  id: string;
  kind: StatementKind;
  /** Pago com dinheiro pessoal pela empresa (retirada) ou por fora, para a legenda. */
  note: string | null;
  subtitle: string;
  title: string;
};

export type StatementTotals = {
  expenseCents: number;
  incomeCents: number;
  outsideCents: number;
  passthroughCents: number;
  resultCents: number;
};

export const statementKindFilters = [
  { label: "Tudo", value: "all" },
  { label: "Entradas", value: "in" },
  { label: "Saídas", value: "out" },
  { label: "Fora do caixa", value: "aside" },
] as const;

export type StatementFilter = (typeof statementKindFilters)[number]["value"];

export function parseStatementFilter(value: string | undefined): StatementFilter {
  return statementKindFilters.some((filter) => filter.value === value)
    ? (value as StatementFilter)
    : "all";
}

/** Entra ou sai do saldo da empresa; as outras duas só informam. */
export function affectsBalance(kind: StatementKind) {
  return kind === "income" || kind === "expense";
}

function cents(value: number | string | null | undefined) {
  return persistedToCents(value ?? 0) ?? 0;
}

function joinParts(parts: (string | null | undefined)[]) {
  return parts.filter(Boolean).join(" · ");
}

function originLabel(expense: StatementExpense) {
  const source = expense.outside_source as OutsideSource | null;
  const label = source ? (outsideSourceLabel[source] ?? "Por fora") : "Por fora";
  if (!expense.outside_payer) return label;
  return source === "loan"
    ? `${label} de ${expense.outside_payer}`
    : `${label}: ${expense.outside_payer}`;
}

/** Parte da despesa que saiu da conta da empresa: a mesma regra do banco. */
export function expenseCompanyCents(expense: StatementExpense) {
  if (expense.company_paid_amount !== null && expense.company_paid_amount !== undefined) {
    return cents(expense.company_paid_amount);
  }
  return expense.paid_by_company ? cents(expense.amount) : 0;
}

export function buildStatementEntries(
  charges: StatementCharge[],
  expenses: StatementExpense[],
  timeZone: string,
): StatementEntry[] {
  const entries: StatementEntry[] = [];

  for (const charge of charges) {
    if (!charge.paid_at) continue;
    const date = isoDateOfInstant(charge.paid_at, timeZone);
    const fee = cents(charge.additional_fee);
    const own = cents(charge.company_revenue) + (charge.additional_fee_is_revenue ? fee : 0);
    const passthrough = cents(charge.media_budget) + (charge.additional_fee_is_revenue ? 0 : fee);
    const client = charge.own_products?.name ?? charge.clients?.name ?? "Cliente";
    const href = `/cobrancas?focus=${charge.id}`;
    if (own > 0) {
      entries.push({
        cents: own,
        date,
        group: client,
        href,
        id: `charge-${charge.id}`,
        kind: "income",
        note: null,
        subtitle: joinParts([charge.description, charge.payment_method]),
        title: client,
      });
    }
    if (passthrough > 0) {
      entries.push({
        cents: passthrough,
        date,
        group: client,
        href,
        id: `charge-${charge.id}-passthrough`,
        kind: "passthrough",
        note: "Verba de mídia ou repasse: dinheiro do cliente que passou pela conta",
        subtitle: joinParts([charge.description, "verba de mídia e repasse"]),
        title: client,
      });
    }
  }

  for (const expense of expenses) {
    if (!expense.paid_at) continue;
    const date = isoDateOfInstant(expense.paid_at, timeZone);
    const total = cents(expense.amount);
    const company = expenseCompanyCents(expense);
    const outside = Math.max(0, total - company);
    const category = expenseCategoryLabel(expense.category);
    const href = `/despesas?focus=${expense.id}`;
    const split = company > 0 && outside > 0;
    if (company > 0) {
      entries.push({
        cents: company,
        date,
        group: category,
        href,
        id: `expense-${expense.id}`,
        kind: "expense",
        note:
          expense.expense_scope === "personal"
            ? "Gasto pessoal pago pela conta da empresa"
            : expense.expense_scope === "third_party"
              ? "Repasse pago pela conta da empresa"
              : null,
        subtitle: joinParts([
          category,
          expense.clients?.name,
          expense.payment_method,
          split ? "parte da empresa" : null,
        ]),
        title: expense.description,
      });
    }
    if (outside > 0) {
      entries.push({
        cents: outside,
        date,
        group: originLabel(expense),
        href,
        id: `expense-${expense.id}-outside`,
        kind: "outside",
        note: originLabel(expense),
        subtitle: joinParts([category, split ? "parte paga por fora" : "pago por fora"]),
        title: expense.description,
      });
    }
  }

  // Mais recente primeiro; no mesmo dia, entradas antes das saídas, como no app do banco.
  const order: Record<StatementKind, number> = {
    expense: 2,
    income: 0,
    outside: 3,
    passthrough: 1,
  };
  return entries.sort(
    (left, right) =>
      right.date.localeCompare(left.date) ||
      order[left.kind] - order[right.kind] ||
      right.cents - left.cents,
  );
}

export function statementTotals(entries: StatementEntry[]): StatementTotals {
  const totals = { expenseCents: 0, incomeCents: 0, outsideCents: 0, passthroughCents: 0 };
  for (const entry of entries) totals[`${entry.kind}Cents`] += entry.cents;
  return { ...totals, resultCents: totals.incomeCents - totals.expenseCents };
}

export function filterStatementEntries(
  entries: StatementEntry[],
  filter: StatementFilter,
  query: string,
) {
  const needle = normalize(query);
  return entries.filter((entry) => {
    if (filter === "in" && entry.kind !== "income") return false;
    if (filter === "out" && entry.kind !== "expense") return false;
    if (filter === "aside" && affectsBalance(entry.kind)) return false;
    if (!needle) return true;
    return normalize(`${entry.title} ${entry.subtitle} ${entry.note ?? ""}`).includes(needle);
  });
}

export type StatementDay = { date: string; entries: StatementEntry[]; netCents: number };

/** Dias com o líquido do dia (só o que mexe no saldo), na ordem das entradas. */
export function groupStatementByDay(entries: StatementEntry[]): StatementDay[] {
  const days: StatementDay[] = [];
  for (const entry of entries) {
    let day = days.at(-1);
    if (!day || day.date !== entry.date) {
      day = { date: entry.date, entries: [], netCents: 0 };
      days.push(day);
    }
    day.entries.push(entry);
    if (entry.kind === "income") day.netCents += entry.cents;
    if (entry.kind === "expense") day.netCents -= entry.cents;
  }
  return days;
}

export type StatementShare = { cents: number; label: string; share: number };

function ranking(entries: StatementEntry[], kind: StatementKind, limit: number): StatementShare[] {
  const byGroup = new Map<string, number>();
  let total = 0;
  for (const entry of entries) {
    if (entry.kind !== kind) continue;
    byGroup.set(entry.group, (byGroup.get(entry.group) ?? 0) + entry.cents);
    total += entry.cents;
  }
  return [...byGroup.entries()]
    .map(([label, value]) => ({ cents: value, label, share: total ? value / total : 0 }))
    .sort((left, right) => right.cents - left.cents)
    .slice(0, limit);
}

export type StatementInsights = {
  /** Média por recebimento de receita própria. */
  averageIncomeCents: number;
  biggestExpense: StatementEntry | null;
  incomeCount: number;
  /** Resultado sobre a receita própria; `null` sem receita. */
  margin: number | null;
  /** Pago com empréstimo no período, por quem emprestou. */
  loans: StatementShare[];
  /** Gastos pessoais e repasses pagos pela conta da empresa. */
  personalFromCompanyCents: number;
  previous: StatementTotals | null;
  topCategories: StatementShare[];
  topClients: StatementShare[];
};

export function statementInsights(
  entries: StatementEntry[],
  previousEntries: StatementEntry[] | null,
): StatementInsights {
  const totals = statementTotals(entries);
  const incomes = entries.filter((entry) => entry.kind === "income");
  const expenses = entries.filter((entry) => entry.kind === "expense");
  return {
    averageIncomeCents: incomes.length ? Math.round(totals.incomeCents / incomes.length) : 0,
    biggestExpense: expenses.reduce<StatementEntry | null>(
      (biggest, entry) => (!biggest || entry.cents > biggest.cents ? entry : biggest),
      null,
    ),
    incomeCount: incomes.length,
    loans: ranking(
      entries.filter((entry) => entry.kind === "outside" && entry.group.startsWith("Empréstimo")),
      "outside",
      5,
    ),
    margin: totals.incomeCents > 0 ? totals.resultCents / totals.incomeCents : null,
    personalFromCompanyCents: expenses
      .filter((entry) => entry.note !== null)
      .reduce((sum, entry) => sum + entry.cents, 0),
    previous: previousEntries ? statementTotals(previousEntries) : null,
    topCategories: ranking(entries, "expense", 5),
    topClients: ranking(entries, "income", 5),
  };
}

/** Período anterior de mesmo tamanho, para comparar ("vs. 30 dias antes"). */
export function previousPeriod(start: string, end: string) {
  const day = 24 * 60 * 60 * 1000;
  const startTime = Date.parse(`${start}T00:00:00.000Z`);
  const endTime = Date.parse(`${end}T00:00:00.000Z`);
  const length = Math.round((endTime - startTime) / day) + 1;
  const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
  return { end: iso(startTime - day), start: iso(startTime - length * day) };
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}
