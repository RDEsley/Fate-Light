import { z } from "zod";

import {
  expenseCategoryNameMax,
  isDefaultExpenseCategory,
  normalizeExpenseCategory,
} from "./expense-categories";
import { expenseRecurrenceValues } from "./expense-recurrence";
import { persistedToCents } from "./money";
import { billingFrequencyValues } from "./recurrence";
import { expenseScopeValues } from "./expense-scope";

/**
 * Aceita decimal canônico ("12.34") ou número.
 * "" falha — use moneyFromForm ("" → 0) ou optionalMoney / nullableMoney quando fizer sentido.
 */
const money = z
  .union([z.number(), z.string()])
  .transform((value, ctx) => {
    if (typeof value === "number") return value;
    const trimmed = value.trim();
    if (!trimmed) {
      ctx.addIssue({ code: "invalid_type", expected: "number", received: "undefined" });
      return z.NEVER;
    }
    // Hidden do MoneyField envia canônico com ponto; vírgula só cobre colagem residual.
    if (!/^-?\d+([.,]\d{1,2})?$/.test(trimmed)) {
      ctx.addIssue({ code: "custom", message: "Valor monetário inválido" });
      return z.NEVER;
    }
    const parsed = Number(trimmed.replace(",", "."));
    if (!Number.isFinite(parsed)) {
      ctx.addIssue({ code: "custom", message: "Valor monetário inválido" });
      return z.NEVER;
    }
    return parsed;
  })
  .pipe(z.number().finite().min(0).max(9_999_999_999_999.99));

/** Campo monetário de formulário: vazio vira 0 (padrão de receita/mídia/adicional). */
const moneyFromForm = z.preprocess(
  (value) => (value === "" || value === null || value === undefined ? 0 : value),
  money,
);

const optionalText = (maximum: number) => z.string().trim().max(maximum);
const optionalMoney = z.union([z.literal(""), money]);
const nullableMoney = z.preprocess(
  (value) => (value === "" || value === null || value === undefined ? null : value),
  money.nullable(),
);
const nullableInteger = (maximum: number) =>
  z.preprocess(
    (value) => (value === "" || value === null || value === undefined ? null : value),
    z.coerce.number().int().min(1).max(maximum).nullable(),
  );

export const identifierSchema = z.string().uuid();

/**
 * Vínculo opcional com empresa/marca do cliente (ADR-0020): "" significa "geral". O campo
 * some do formulário quando o cliente não tem nenhuma empresa cadastrada, então `null`
 * precisa valer o mesmo que vazio — senão o seletor ausente reprovaria o envio inteiro.
 */
const optionalIdentifier = z
  .union([z.literal(""), z.null(), identifierSchema])
  .optional()
  .transform((value) => value ?? "");

/**
 * Natureza do custo adicional (ADR-0018). Ausente ou vazio vale como receita própria:
 * é o default da coluna e o comportamento que o dashboard já praticava.
 */
const additionalFeeNature = z
  .union([z.literal(""), z.enum(["revenue", "passthrough"])])
  .default("")
  .transform((value) => value !== "passthrough");

export const clientServiceSchema = z
  .object({
    additionalFee: moneyFromForm,
    additionalFeeIsRevenue: additionalFeeNature,
    adjustmentIntervalMonths: nullableInteger(60),
    adjustmentRate: nullableMoney,
    /** "once": avisa uma vez, daqui a N meses; "repeat" (padrão): a cada N meses. */
    adjustmentRepeats: z
      .enum(["once", "repeat", ""])
      .default("")
      .transform((value) => value !== "once"),
    /** Novo valor mensal pretendido: só referência, não muda o preço do serviço. */
    adjustmentTargetPrice: nullableMoney,
    billingType: z.enum(billingFrequencyValues),
    description: optionalText(3000),
    discountType: z.enum(["none", "percentage", "fixed"]),
    discountValue: moneyFromForm,
    installmentCount: z.coerce.number().int().min(1).max(120),
    listPrice: moneyFromForm,
    mediaBudget: moneyFromForm,
    name: z.string().trim().min(2).max(120),
    nextDueDate: z.string().date(),
    notes: optionalText(5000),
    promotionalCycles: nullableInteger(60),
    promotionalPrice: nullableMoney,
    serviceId: z.union([z.literal(""), identifierSchema]),
    startDate: z.string().date(),
  })
  .refine((value) => value.nextDueDate >= value.startDate, { path: ["nextDueDate"] })
  .refine(
    (value) =>
      (value.discountType === "none" && value.discountValue === 0) ||
      (value.discountType === "percentage" && value.discountValue <= 100) ||
      (value.discountType === "fixed" && value.discountValue <= value.listPrice),
    { path: ["discountValue"] },
  )
  .refine(
    (value) =>
      (value.promotionalPrice === null && value.promotionalCycles === null) ||
      (value.promotionalPrice !== null && value.promotionalCycles !== null),
    { path: ["promotionalPrice"] },
  )
  .refine(
    (value) =>
      value.adjustmentIntervalMonths !== null ||
      (value.adjustmentRate === null && value.adjustmentTargetPrice === null),
    { path: ["adjustmentIntervalMonths"] },
  )
  // Com o lembrete ligado, a referência é um percentual ou um novo valor mensal.
  .refine(
    (value) =>
      value.adjustmentIntervalMonths === null ||
      (value.adjustmentRate !== null
        ? value.adjustmentRate <= 100
        : value.adjustmentTargetPrice !== null && value.adjustmentTargetPrice > 0),
    { path: ["adjustmentRate"] },
  );

/**
 * Cobrança de entrada cobrada na assinatura, à parte da agenda do serviço: cobre o período
 * entre o início e o primeiro vencimento sem duplicar um ciclo.
 */
export const serviceEntrySchema = z.object({
  amount: money.pipe(z.number().positive()),
  dueDate: z.string().date(),
});

export const serviceCatalogSchema = z
  .object({
    adjustmentIntervalMonths: nullableInteger(60),
    adjustmentRate: nullableMoney,
    billingType: z.enum(billingFrequencyValues),
    defaultPrice: moneyFromForm,
    description: optionalText(3000),
    name: z.string().trim().min(2).max(120),
  })
  .refine(
    (value) =>
      (value.adjustmentIntervalMonths === null && value.adjustmentRate === null) ||
      (value.adjustmentIntervalMonths !== null &&
        value.adjustmentRate !== null &&
        value.adjustmentRate <= 100),
    { path: ["adjustmentIntervalMonths"] },
  );

/**
 * Receita própria de uma cobrança. O custo adicional só entra quando declarado como
 * receita (ADR-0018); como repasse ele acompanha a verba de mídia e nunca compõe
 * faturamento, resultado ou margem — a mesma separação da ADR-0001.
 */
export function ownRevenue(charge: {
  additional_fee: number | string | null;
  additional_fee_is_revenue?: boolean | null;
  company_revenue: number | string | null;
}) {
  const additional =
    charge.additional_fee_is_revenue === false ? 0 : Number(charge.additional_fee ?? 0);
  return Number(charge.company_revenue ?? 0) + additional;
}

/** A mesma receita própria em centavos inteiros (ADR-0005), para somar sem resíduo. */
export function ownRevenueCents(charge: {
  additional_fee: number | string | null;
  additional_fee_is_revenue?: boolean | null;
  company_revenue: number | string | null;
}) {
  const additional =
    charge.additional_fee_is_revenue === false ? 0 : (persistedToCents(charge.additional_fee) ?? 0);
  return (persistedToCents(charge.company_revenue) ?? 0) + additional;
}

export const chargeSchema = z
  .object({
    additionalFee: moneyFromForm,
    additionalFeeIsRevenue: additionalFeeNature,
    alreadyPaid: z.boolean(),
    clientEntityId: optionalIdentifier,
    clientId: identifierSchema,
    companyRevenue: moneyFromForm,
    description: z.string().trim().min(2).max(200),
    /** Nulo: sem data prevista (ADR-0032). */
    dueDate: z.string().date().nullable(),
    mediaBudget: moneyFromForm,
    notes: optionalText(5000),
    paymentMethod: optionalText(80),
  })
  .refine((value) => value.companyRevenue + value.mediaBudget + value.additionalFee > 0, {
    path: ["companyRevenue"],
  })
  // "Já paga" usa o vencimento como data do pagamento: sem data não há o que registrar.
  .refine((value) => !value.alreadyPaid || value.dueDate !== null, {
    message: "Cobrança já paga precisa da data do pagamento.",
    path: ["dueDate"],
  })
  .refine((value) => !value.alreadyPaid || value.paymentMethod.length >= 2, {
    path: ["paymentMethod"],
  });

/**
 * Edição de cobrança pendente. Cliente, serviço e situação não mudam por aqui: trocar de
 * dono é a transferência de dados, e pagar ou cancelar têm fluxos próprios com histórico.
 */
export const chargeEditSchema = z
  .object({
    additionalFee: moneyFromForm,
    additionalFeeIsRevenue: additionalFeeNature,
    companyRevenue: moneyFromForm,
    description: z.string().trim().min(2).max(200),
    dueDate: z.string().date().nullable(),
    id: identifierSchema,
    mediaBudget: moneyFromForm,
    notes: optionalText(5000),
  })
  .refine((value) => value.companyRevenue + value.mediaBudget + value.additionalFee > 0, {
    path: ["companyRevenue"],
  });

/**
 * Categoria padrão ou nome próprio (ADR-0034). O texto chega normalizado: "hospedagem" vira o
 * código `hosting` e o nome novo ganha a primeira letra maiúscula.
 */
const expenseCategory = z
  .string()
  .transform(normalizeExpenseCategory)
  .pipe(
    z
      .string()
      .min(1, "Escolha ou digite uma categoria.")
      .refine(
        (value) => isDefaultExpenseCategory(value) || value.length >= 2,
        "Use pelo menos 2 caracteres na categoria.",
      )
      .refine(
        (value) => value.length <= expenseCategoryNameMax,
        `Use até ${expenseCategoryNameMax} caracteres na categoria.`,
      )
      .refine(
        (value) => isDefaultExpenseCategory(value) || /^[\p{L}\p{N}]/u.test(value),
        "Comece a categoria com uma letra ou número.",
      ),
  );

/** Natureza do custo e débito automático (ADR-0036), comuns à criação e à edição. */
const expenseOwnership = {
  autoPay: z.boolean().default(false),
  expenseScope: z.enum(expenseScopeValues).default("company"),
  /** Pessoal pago pela conta da empresa: o painel mostra como retirada (ADR-0036). */
  paidByCompany: z.boolean().default(false),
  reimbursedBy: z.string().trim().max(120).default(""),
};

const namesReimburser = (value: { expenseScope: string; reimbursedBy: string }) =>
  value.expenseScope !== "third_party" || value.reimbursedBy.length >= 2;

const reimburserIssue = { message: "Informe quem reembolsa.", path: ["reimbursedBy"] };

/** Edição de despesa a pagar: corrige o lançamento, sem mudar tipo, cliente nem recorrência. */
export const expenseEditSchema = z
  .object({
    amount: money.refine((value) => value > 0),
    category: expenseCategory,
    clientEntityId: optionalIdentifier,
    clientId: z.union([z.literal(""), identifierSchema]),
    description: z.string().trim().min(2).max(200),
    dueDate: z.string().date(),
    enableRecurrence: z.boolean(),
    id: identifierSchema,
    notes: optionalText(5000),
    recurrenceFrequency: z.enum(expenseRecurrenceValues).default("monthly"),
    ...expenseOwnership,
  })
  .refine(namesReimburser, reimburserIssue);

export const expenseSchema = z
  .object({
    amount: money.refine((value) => value > 0),
    category: expenseCategory,
    clientEntityId: optionalIdentifier,
    clientId: z.union([z.literal(""), identifierSchema]),
    description: z.string().trim().min(2).max(200),
    dueDate: z.string().date(),
    enableRecurrence: z.boolean(),
    expenseType: z.enum(["fixed", "variable"]),
    notes: optionalText(5000),
    recurrenceFrequency: z.enum(expenseRecurrenceValues).default("monthly"),
    status: z.enum(["pending", "paid"]),
    ...expenseOwnership,
  })
  .refine(namesReimburser, reimburserIssue)
  .refine((value) => !value.enableRecurrence || value.expenseType === "fixed", {
    path: ["enableRecurrence"],
  })
  // Espelha `expenses_entity_requires_client_check`: despesa sem cliente não tem entidade.
  .refine((value) => !value.clientEntityId || Boolean(value.clientId), {
    path: ["clientEntityId"],
  });

/**
 * Destino depois de uma ação financeira. As listas aceitam a busca atual (filtros, período,
 * página) para o usuário voltar exatamente para onde estava; só caracteres de query simples,
 * sem esquema nem host, para o redirect nunca sair do sistema. O limite comporta a maior busca
 * da tela (80 caracteres, até nove posições cada um depois de codificados) com os filtros.
 */
export const financialReturnToSchema = z
  .string()
  .trim()
  .max(1200)
  .refine(
    (value) =>
      /^\/(cobrancas|despesas|dominios|alertas|financeiro)(\?[A-Za-z0-9_\-=&%.,:+*]*)?$/.test(
        value,
      ) || /^\/clientes\/[0-9a-f-]{36}$/i.test(value),
    { message: "Destino de retorno inválido" },
  );

export const paidFinancialDeletionSchema = z.object({
  id: identifierSchema,
  recordType: z.enum(["charge", "expense"]),
  returnTo: z.union([z.literal(""), financialReturnToSchema]).optional(),
});

/** Nome do domínio como o banco guarda: minúsculo, sem protocolo nem caminho. */
export const domainNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform(
    (value) =>
      value
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .split("/")[0] ?? "",
  )
  .pipe(z.string().regex(/^[a-z0-9]([a-z0-9.-]{1,251}[a-z0-9])?$/));

export const domainSchema = z.object({
  autoRenew: z.boolean(),
  clientEntityId: optionalIdentifier,
  // Sem cliente: o domínio é da própria empresa (o site, um domínio reservado).
  clientId: z.union([z.literal(""), z.null(), identifierSchema]).transform((value) => value ?? ""),
  cost: optionalMoney,
  domain: domainNameSchema,
  expiresOn: z.string().date(),
  notes: optionalText(5000),
  paymentResponsibility: z.string().trim().min(2).max(120),
  // Aceita tanto o nome do registrador ("GoDaddy") quanto o link do site; se vier com
  // protocolo, limpamos para poder detectar e linkar automaticamente na exibição.
  registrar: z
    .string()
    .trim()
    .transform((value) => value.replace(/^https?:\/\//i, "").replace(/\/+$/, ""))
    .pipe(z.string().max(120)),
});

/** Data do pagamento informada na baixa; vazia ou ausente significa "agora". */
export const paidOnSchema = z.union([z.literal(""), z.string().date()]).default("");

/** Forma de pagamento da baixa de despesa: opcional, com o mesmo limite da cobrança. */
export const expensePaymentMethodSchema = z
  .string()
  .trim()
  .refine((value) => value === "" || (value.length >= 2 && value.length <= 80));

export const paymentSchema = z.object({
  id: identifierSchema,
  paidOn: paidOnSchema,
  paymentMethod: z.string().trim().min(2).max(80),
});

/**
 * Valor extra recebido junto do pagamento (ADR-0030). Vazio ou zero: não há extra. A natureza
 * segue a do adicional (ADR-0018) e a descrição é opcional; o banco dá um nome padrão.
 */
export const settlementExtraSchema = z.object({
  amount: moneyFromForm,
  description: z
    .string()
    .trim()
    .max(200)
    .refine((value) => value === "" || value.length >= 2),
  isRevenue: additionalFeeNature,
});

export const delayReasonSchema = z
  .object({
    code: z.enum([
      "client_requested",
      "invoice_issue",
      "payment_rescheduled",
      "commercial_negotiation",
      "internal_follow_up",
      "other",
    ]),
    id: identifierSchema,
    reason: z.string().trim().min(2).max(500),
  })
  .refine((value) => value.code !== "other" || value.reason.length >= 4, {
    path: ["reason"],
  });

export const cancellationReasons = [
  ["client_withdrew", "Cliente desistiu"],
  ["service_not_delivered", "Serviço não foi executado"],
  ["duplicate_charge", "Cobrança duplicada"],
  ["entry_error", "Erro de lançamento"],
  ["renegotiated", "Renegociado em outra cobrança"],
  ["other", "Outro motivo"],
] as const;

export const cancellationSchema = z
  .object({
    code: z.enum(cancellationReasons.map(([value]) => value) as [string, ...string[]]),
    id: identifierSchema,
    reason: z.string().trim().min(2).max(500),
    /** Gera a cobrança do próximo ciclo quando a cancelada era o ciclo atual de um serviço. */
    scheduleNext: z.boolean().default(true),
  })
  .refine((value) => value.code !== "other" || value.reason.length >= 4, { path: ["reason"] });

export const serviceStateSchema = z.enum(["active", "paused", "ended"]);

export const operationalDeletionSchema = z.object({
  clientId: z.union([z.literal(""), identifierSchema]),
  id: identifierSchema,
  recordType: z.enum(["charge", "domain", "expense", "service"]),
});

export function optional(value: string) {
  return value || null;
}
