import { expenseCategoryLabel } from "@/features/mvp/expense-categories";
import { persistedToCents } from "@/features/mvp/money";

import { csvCents, csvDate, csvInstantDate, csvMoney } from "./csv";

type Money = number | string | null;
type Documents = { kind: string }[] | null;

export type ChargeCsvSource = {
  additional_fee: Money;
  additional_fee_is_revenue: boolean | null;
  cancel_reason: string | null;
  cancelled_at: string | null;
  client_entities: { display_name: string } | null;
  clients: { name: string } | null;
  company_revenue: Money;
  delay_reason: string | null;
  description: string;
  due_date: string | null;
  fiscal_documents: Documents;
  gross_total: Money;
  media_budget: Money;
  notes: string | null;
  paid_at: string | null;
  payment_method: string | null;
  status: string;
};

export type ExpenseCsvSource = {
  amount: Money;
  category: string;
  client_entities: { display_name: string } | null;
  clients: { name: string } | null;
  description: string;
  due_date: string | null;
  expense_type: string | null;
  fiscal_documents: Documents;
  notes: string | null;
  paid_at: string | null;
  payment_method: string | null;
  recurrence_frequency: string | null;
  recurrence_group_id: string | null;
  status: string;
};

export const chargeCsvHeaders = [
  "Cliente",
  "Empresa",
  "Descrição",
  "Situação",
  "Vencimento",
  "Pago em",
  "Cancelado em",
  "Forma de pagamento",
  "Receita própria",
  "Verba de mídia",
  "Adicional",
  "Adicional é receita",
  "Total bruto",
  "Nota fiscal",
  "Comprovante",
  "Motivo do atraso",
  "Motivo do cancelamento",
  "Observações",
] as const;

export const expenseCsvHeaders = [
  "Descrição",
  "Categoria",
  "Tipo",
  "Recorrência",
  "Situação",
  "Vencimento",
  "Pago em",
  "Forma de pagamento",
  "Valor",
  "Cliente",
  "Empresa",
  "Nota fiscal",
  "Comprovante",
  "Observações",
] as const;

const chargeStatusLabels: Record<string, string> = {
  cancelled: "Cancelada",
  paid: "Paga",
  pending: "Pendente",
};

function yesNo(value: boolean) {
  return value ? "Sim" : "Não";
}

function hasDocument(documents: Documents, kind: string) {
  return yesNo((documents ?? []).some((document) => document.kind === kind));
}

/** Pendente com vencimento antes de hoje aparece como "Vencida", igual à lista. */
function openStatusLabel(status: string, dueDate: string | null, today: string) {
  if (status === "pending" && dueDate && dueDate < today) return "Vencida";
  return chargeStatusLabels[status] ?? status;
}

/**
 * Receita própria em centavos: valor da empresa mais o adicional quando ele é receita (ADR-0001 e
 * ADR-0018). É a mesma conta do painel, sem somar reais em ponto flutuante.
 */
export function chargeOwnRevenueCents(charge: ChargeCsvSource) {
  const revenue = persistedToCents(charge.company_revenue) ?? 0;
  const fee =
    charge.additional_fee_is_revenue === false ? 0 : (persistedToCents(charge.additional_fee) ?? 0);
  return revenue + fee;
}

export function chargeCsvRow(charge: ChargeCsvSource, timeZone: string, today: string) {
  return [
    charge.clients?.name ?? "",
    charge.client_entities?.display_name ?? "",
    charge.description,
    openStatusLabel(charge.status, charge.due_date, today),
    csvDate(charge.due_date),
    csvInstantDate(charge.paid_at, timeZone),
    csvInstantDate(charge.cancelled_at, timeZone),
    charge.payment_method ?? "",
    csvCents(chargeOwnRevenueCents(charge)),
    csvMoney(charge.media_budget),
    csvMoney(charge.additional_fee),
    yesNo(charge.additional_fee_is_revenue !== false),
    csvMoney(charge.gross_total),
    hasDocument(charge.fiscal_documents, "invoice"),
    hasDocument(charge.fiscal_documents, "payment_proof"),
    charge.delay_reason ?? "",
    charge.cancel_reason ?? "",
    charge.notes ?? "",
  ];
}

export function expenseCsvRow(expense: ExpenseCsvSource, timeZone: string, today: string) {
  return [
    expense.description,
    expenseCategoryLabel(expense.category),
    expense.expense_type === "fixed" ? "Fixa" : "Variável",
    // Mesma regra da coluna "Tipo" da lista: mensal só quando faz parte de uma recorrência.
    expense.recurrence_group_id && expense.recurrence_frequency === "monthly" ? "Mensal" : "Avulsa",
    openStatusLabel(expense.status, expense.due_date, today),
    csvDate(expense.due_date),
    csvInstantDate(expense.paid_at, timeZone),
    expense.payment_method ?? "",
    csvMoney(expense.amount),
    expense.clients?.name ?? "",
    expense.client_entities?.display_name ?? "",
    hasDocument(expense.fiscal_documents, "invoice"),
    hasDocument(expense.fiscal_documents, "payment_proof"),
    expense.notes ?? "",
  ];
}
