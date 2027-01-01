import { expenseCategoryLabel } from "@/features/mvp/expense-categories";
import { expenseRecurrenceShortLabel } from "@/features/mvp/expense-recurrence";
import { expenseScopeLabel } from "@/features/mvp/expense-scope";
import { ownRevenueCents } from "@/features/mvp/schemas";

import { formatCurrency, isoDateOfInstant } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";

import { csvCents, csvDate } from "./csv";
import type { SheetCell, SheetColumn } from "./xlsx";

type Money = number | string | null;
type Documents = { kind: string }[] | null;

export type ChargeCsvSource = {
  additional_fee: Money;
  additional_fee_is_revenue: boolean | null;
  cancel_reason: string | null;
  cancelled_at: string | null;
  client_entities: { display_name: string } | null;
  clients: { name: string } | null;
  /** Receita de produto próprio: o nome dele vai na coluna do cliente. */
  own_products?: { name: string } | null;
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
  auto_pay: boolean;
  category: string;
  client_entities: { display_name: string } | null;
  clients: { name: string } | null;
  description: string;
  due_date: string | null;
  expense_scope: string;
  expense_type: string | null;
  fiscal_documents: Documents;
  notes: string | null;
  paid_at: string | null;
  /** Ausente em fontes antigas: vale como saída da conta da empresa (ADR-0037). */
  paid_by_company?: boolean | null;
  /** Pagamento dividido: parte que saiu da conta da empresa (ADR-0041). */
  company_paid_amount?: number | string | null;
  payment_method: string | null;
  recurrence_frequency: string | null;
  recurrence_group_id: string | null;
  reimbursed_by: string | null;
  status: string;
};

/**
 * Colunas na ordem de leitura: quando vence e em que situação está, de quem é, quanto vale e,
 * por último, o que é detalhe (documentos, motivos, observações). CSV e planilha usam a mesma
 * lista, então os dois arquivos saem iguais.
 */
export const chargeExportColumns = [
  { header: "Vencimento", width: 12 },
  { header: "Situação", width: 11 },
  { header: "Cliente", width: 28 },
  { header: "Empresa", width: 22 },
  { header: "Descrição", width: 36 },
  { header: "Total bruto", width: 15 },
  { header: "Receita própria", width: 15 },
  { header: "Verba de mídia", width: 15 },
  { header: "Adicional", width: 13 },
  { header: "Adicional é receita", width: 12 },
  { header: "Pago em", width: 12 },
  { header: "Forma de pagamento", width: 18 },
  { header: "Cancelado em", width: 13 },
  { header: "Nota fiscal", width: 11 },
  { header: "Comprovante", width: 12 },
  { header: "Motivo do atraso", width: 28 },
  { header: "Motivo do cancelamento", width: 28 },
  { header: "Observações", width: 40 },
] as const satisfies readonly SheetColumn[];

export const expenseExportColumns = [
  { header: "Vencimento", width: 12 },
  { header: "Situação", width: 11 },
  { header: "Descrição", width: 36 },
  { header: "Categoria", width: 20 },
  { header: "Valor", width: 15 },
  { header: "Tipo", width: 10 },
  { header: "Recorrência", width: 12 },
  { header: "Pago em", width: 12 },
  { header: "Forma de pagamento", width: 18 },
  { header: "Cliente", width: 26 },
  { header: "Empresa", width: 22 },
  { header: "De quem é", width: 14 },
  { header: "Quem reembolsa", width: 20 },
  { header: "Saiu da conta da empresa", width: 14 },
  { header: "Pagamento automático", width: 12 },
  { header: "Nota fiscal", width: 11 },
  { header: "Comprovante", width: 12 },
  { header: "Observações", width: 40 },
] as const satisfies readonly SheetColumn[];

export const chargeCsvHeaders = chargeExportColumns.map((column) => column.header);
export const expenseCsvHeaders = expenseExportColumns.map((column) => column.header);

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

const text = (value: string | null | undefined): SheetCell => ({
  kind: "text",
  value: value ?? "",
});
const money = (value: Money): SheetCell => ({ kind: "money", cents: persistedToCents(value) });
const date = (iso: string | null | undefined): SheetCell => ({ kind: "date", iso: iso ?? null });
/** Instante (pagamento, cancelamento) como o dia em que aconteceu no fuso do workspace. */
const instantDate = (value: string | null, timeZone: string): SheetCell =>
  date(value ? isoDateOfInstant(value, timeZone) : null);

export function chargeExportRow(charge: ChargeCsvSource, timeZone: string, today: string) {
  return [
    date(charge.due_date),
    text(openStatusLabel(charge.status, charge.due_date, today)),
    text(charge.own_products?.name ?? charge.clients?.name),
    text(charge.client_entities?.display_name),
    text(charge.description),
    money(charge.gross_total),
    { kind: "money", cents: ownRevenueCents(charge) },
    money(charge.media_budget),
    money(charge.additional_fee),
    text(yesNo(charge.additional_fee_is_revenue !== false)),
    instantDate(charge.paid_at, timeZone),
    text(charge.payment_method),
    instantDate(charge.cancelled_at, timeZone),
    text(hasDocument(charge.fiscal_documents, "invoice")),
    text(hasDocument(charge.fiscal_documents, "payment_proof")),
    text(charge.delay_reason),
    text(charge.cancel_reason),
    text(charge.notes),
  ] satisfies SheetCell[];
}

export function expenseExportRow(expense: ExpenseCsvSource, timeZone: string, today: string) {
  return [
    date(expense.due_date),
    text(openStatusLabel(expense.status, expense.due_date, today)),
    text(expense.description),
    text(expenseCategoryLabel(expense.category)),
    money(expense.amount),
    text(expense.expense_type === "fixed" ? "Fixa" : "Variável"),
    // Mesma regra da coluna "Tipo" da lista: a frequência só quando faz parte de uma série.
    text(
      expenseRecurrenceShortLabel(expense.recurrence_group_id, expense.recurrence_frequency) ??
        "Avulsa",
    ),
    instantDate(expense.paid_at, timeZone),
    text(expense.payment_method),
    text(expense.clients?.name),
    text(expense.client_entities?.display_name),
    text(expenseScopeLabel(expense.expense_scope)),
    text(expense.reimbursed_by),
    // A mesma regra do painel e do extrato (ADR-0041): divisão primeiro, depois a marca.
    text(
      expense.company_paid_amount !== null && expense.company_paid_amount !== undefined
        ? `Parte: ${formatCurrency(Number(expense.company_paid_amount))}`
        : yesNo(expense.paid_by_company !== false),
    ),
    text(yesNo(expense.auto_pay)),
    text(hasDocument(expense.fiscal_documents, "invoice")),
    text(hasDocument(expense.fiscal_documents, "payment_proof")),
    text(expense.notes),
  ] satisfies SheetCell[];
}

/** A mesma célula no CSV: valor "1234,50" (a planilha soma) e data DD/MM/AAAA. */
export function csvValue(cell: SheetCell) {
  if (cell.kind === "money") return cell.cents === null ? "" : csvCents(cell.cents);
  if (cell.kind === "date") return csvDate(cell.iso);
  return cell.value;
}

export function chargeCsvRow(charge: ChargeCsvSource, timeZone: string, today: string) {
  return chargeExportRow(charge, timeZone, today).map(csvValue);
}

export function expenseCsvRow(expense: ExpenseCsvSource, timeZone: string, today: string) {
  return expenseExportRow(expense, timeZone, today).map(csvValue);
}
