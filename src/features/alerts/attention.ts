import "server-only";

import type { Route } from "next";
import { cache } from "react";

import { alertHorizon, domainAlertHorizon } from "@/features/alerts/offsets";
import { loadRenewalExpenses } from "@/features/domains/domain-list-request";
import {
  addDays,
  formatDatePtBr,
  isoDateInTimeZone,
  isoDateOfInstant,
} from "@/features/mvp/format";
import { isExpenseRecurrence } from "@/features/mvp/expense-recurrence";
import { loadRevenueReminderItems } from "@/features/products/load";
import { loadReportReminderItems } from "@/features/reports/reminder-items";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { joinNames } from "@/lib/text/join-names";

export type AttentionItem = {
  /** Valor da cobrança (bruto) ou da despesa, para a baixa, ou o de referência do lembrete. */
  amount?: number | string | null;
  /** Cliente vinculado a um lembrete avulso. */
  clientId?: string | null;
  /** Lembrete criado pelo assistente para acompanhar uma cobrança: não vira despesa. */
  chargeLinked?: boolean;
  /**
   * Data do vencimento em ISO. Quem agrupa por prazo lê daqui, nunca do texto de `meta`. Na
   * cobrança sem data prevista é o dia em que ela foi aberta, e `undated` vem marcado.
   */
  date: string;
  href: Route;
  id: string;
  meta: string;
  /** Observação do lembrete avulso. */
  notes?: string | null;
  /** "Cliente · Empresa" de quem é o registro; ausente em lembrete e despesa da própria empresa. */
  owner?: string | null;
  /** Repetição de um lembrete avulso (`none` quando não se repete). */
  recurrence?: string;
  severity: "danger" | "warning";
  source: "adjustment" | "charge" | "domain" | "expense" | "manual" | "product" | "report";
  /** Despesa que sai da conta da empresa: a baixa começa nessa resposta (ADR-0041). */
  paidByCompany?: boolean;
  /** Despesa de série ativa: pagar já cria a próxima ocorrência. */
  recurring?: boolean;
  /** Id da cobrança, despesa ou domínio, para agir sem abrir a lista de origem. */
  recordId?: string;
  /** Domínio: despesa já criada para renovar o vencimento atual. */
  renewalExpenseId?: string | null;
  /** O registro em si, sem o prefixo de situação que `title` carrega. */
  subject: string;
  title: string;
  /** Cobrança sem data prevista (ADR-0032): pendente até ser paga, sem prazo para vencer. */
  undated?: boolean;
};

/** "Cliente · Empresa" quando há entidade; só o cliente quando o lançamento é geral. */
function ownerLabel(clientName: string | undefined, entityName: string | undefined) {
  return joinNames([clientName ?? "Cliente", entityName]);
}

function dueLabel(date: string, today: string) {
  if (date < today) return "vencido";
  if (date === today) return "vence hoje";
  return `vence em ${formatDatePtBr(date)}`;
}

/**
 * `cache` porque o AppShell monta o sino em toda página e a central de alertas pede a
 * mesma lista de novo: sem isso a tela de alertas fazia dez consultas para mostrar uma.
 * A chave é o workspace — o contexto em si já vem memoizado por requisição.
 */
export const getAttentionItems = cache(async function getAttentionItems(
  context: Awaited<ReturnType<typeof requireWorkspaceContext>>,
) {
  const today = isoDateInTimeZone(context.workspaceTimezone);
  // Lembretes avulsos não dependem do horizonte: saem junto com a leitura da preferência.
  // O construtor do Supabase só dispara ao ser aguardado; `Promise.resolve` o põe em curso já.
  const manualRequest = Promise.resolve(
    context.supabase
      .from("manual_alerts")
      .select(
        "id, title, notes, amount, due_on, severity, client_id, charge_id, recurrence, clients(name)",
        {
          count: "exact",
        },
      )
      .eq("workspace_id", context.workspaceId)
      .eq("state", "open")
      .order("due_on")
      .limit(50),
  );
  // A antecedência configurada em Configurações da empresa passa a valer de verdade;
  // antes a consulta usava 7 e 30 dias fixos e a preferência do usuário não fazia nada.
  const { data: settings } = await context.supabase
    .from("workspace_settings")
    .select("default_alert_offsets")
    .eq("workspace_id", context.workspaceId)
    .maybeSingle();
  const horizon = alertHorizon(settings?.default_alert_offsets);
  const limit = addDays(today, horizon);
  const domainLimit = addDays(today, domainAlertHorizon(settings?.default_alert_offsets));

  const [
    { count: chargeCount, data: charges },
    { count: expenseCount, data: expenses },
    { count: domainCount, data: domains },
    { count: adjustmentCount, data: adjustments },
    { count: manualCount, data: manualAlerts },
    { count: undatedCount, data: undatedCharges },
    reportItems,
    productItems,
  ] = await Promise.all([
    context.supabase
      .from("charges")
      .select(
        "id, description, due_date, gross_total, clients(name), client_entities(display_name), client_services(status)",
        { count: "exact" },
      )
      .eq("workspace_id", context.workspaceId)
      .eq("status", "pending")
      .lte("due_date", limit)
      .order("due_date")
      .limit(50),
    context.supabase
      .from("expenses")
      .select(
        "id, description, due_date, amount, expense_type, paid_by_company, recurrence_active, recurrence_frequency, recurrence_group_id, clients(name), client_entities(display_name)",
        {
          count: "exact",
        },
      )
      .eq("workspace_id", context.workspaceId)
      .eq("status", "pending")
      .lte("due_date", limit)
      .order("due_date")
      .limit(50),
    context.supabase
      .from("domains")
      .select("id, domain, expires_on, clients(name), client_entities(display_name)", {
        count: "exact",
      })
      .eq("workspace_id", context.workspaceId)
      .eq("status", "active")
      .lte("expires_on", domainLimit)
      .order("expires_on")
      .limit(50),
    context.supabase
      // Serviço pausado não entra no radar: foi o usuário que pediu a pausa.
      .from("client_services")
      .select("id, client_id, name, next_adjustment_date, clients(name)", { count: "exact" })
      .eq("workspace_id", context.workspaceId)
      .eq("status", "active")
      .not("next_adjustment_date", "is", null)
      .lte("next_adjustment_date", limit)
      .order("next_adjustment_date")
      .limit(50),
    manualRequest,
    // Sem data prevista não entra no horizonte: fica à vista até ser paga ou ganhar data.
    context.supabase
      .from("charges")
      .select(
        "id, description, created_at, gross_total, clients(name), client_entities(display_name), client_services(status)",
        { count: "exact" },
      )
      .eq("workspace_id", context.workspaceId)
      .eq("status", "pending")
      .is("due_date", null)
      .order("created_at")
      .limit(50),
    // Relatórios a enviar (ADR-0039): derivados da configuração do cliente, nada gravado.
    loadReportReminderItems(context, today, limit).catch(() => []),
    loadRevenueReminderItems(context, today).catch(() => []),
  ]);

  // Serviço pausado suspende os alertas das cobranças dele (ADR-0015): foi o usuário que pediu.
  // A cobrança continua em Cobranças; só sai do radar até a retomada.
  const visibleCharges = (charges ?? []).flatMap((charge) =>
    charge.client_services?.status !== "paused" && charge.due_date
      ? [{ ...charge, due_date: charge.due_date }]
      : [],
  );
  const hiddenPausedCharges = (charges?.length ?? 0) - visibleCharges.length;
  const visibleUndated = (undatedCharges ?? []).filter(
    (charge) => charge.client_services?.status !== "paused",
  );
  const hiddenPausedUndated = (undatedCharges?.length ?? 0) - visibleUndated.length;

  const renewalExpenses = await loadRenewalExpenses(context, domains ?? []);

  const items: AttentionItem[] = [
    ...reportItems,
    ...productItems,
    ...(manualAlerts ?? []).map((alert) => ({
      amount: alert.amount,
      date: alert.due_on,
      href: `/alertas?focus=manual-${alert.id}` as Route,
      id: `manual-${alert.id}`,
      chargeLinked: Boolean(alert.charge_id),
      clientId: alert.client_id,
      meta: `${alert.notes ? `${alert.notes} · ` : ""}${formatDatePtBr(alert.due_on)}`,
      notes: alert.notes,
      owner: alert.clients?.name ?? null,
      recurrence: alert.recurrence,
      severity: alert.severity as "danger" | "warning",
      source: "manual" as const,
      subject: alert.title,
      title: alert.title,
    })),
    // O alerta funciona como guia: leva direto à cobrança citada, não à lista genérica.
    ...visibleCharges.map((charge) => ({
      amount: charge.gross_total,
      date: charge.due_date,
      href: `/cobrancas?focus=${charge.id}` as Route,
      id: `charge-${charge.id}`,
      recordId: charge.id,
      meta: `${ownerLabel(charge.clients?.name, charge.client_entities?.display_name)} · ${formatDatePtBr(charge.due_date)}`,
      owner: ownerLabel(charge.clients?.name, charge.client_entities?.display_name),
      severity: charge.due_date <= today ? ("danger" as const) : ("warning" as const),
      source: "charge" as const,
      subject: charge.description,
      title:
        charge.due_date < today
          ? `Cobrança vencida: ${charge.description}`
          : charge.due_date === today
            ? `Cobrança vence hoje: ${charge.description}`
            : `Cobrança próxima: ${charge.description}`,
    })),
    ...visibleUndated.map((charge) => ({
      amount: charge.gross_total,
      date: isoDateOfInstant(charge.created_at, context.workspaceTimezone),
      href: `/cobrancas?focus=${charge.id}` as Route,
      id: `charge-${charge.id}`,
      recordId: charge.id,
      meta: `${ownerLabel(charge.clients?.name, charge.client_entities?.display_name)} · sem data prevista`,
      owner: ownerLabel(charge.clients?.name, charge.client_entities?.display_name),
      severity: "warning" as const,
      source: "charge" as const,
      subject: charge.description,
      title: `Cobrança sem data: ${charge.description}`,
      undated: true,
    })),
    ...(expenses ?? []).map((expense) => ({
      amount: expense.amount,
      date: expense.due_date,
      href: `/despesas?focus=${expense.id}` as Route,
      id: `expense-${expense.id}`,
      paidByCompany: expense.paid_by_company !== false,
      recurring:
        expense.expense_type === "fixed" &&
        Boolean(expense.recurrence_active && expense.recurrence_group_id) &&
        isExpenseRecurrence(expense.recurrence_frequency),
      recordId: expense.id,
      meta: expense.client_entities?.display_name
        ? `${expense.client_entities.display_name} · vencimento ${formatDatePtBr(expense.due_date)}`
        : `Vencimento ${formatDatePtBr(expense.due_date)}`,
      // Despesa da própria empresa não tem dono: nada de "Cliente" inventado.
      owner: expense.clients?.name
        ? ownerLabel(expense.clients.name, expense.client_entities?.display_name)
        : (expense.client_entities?.display_name ?? null),
      severity: expense.due_date <= today ? ("danger" as const) : ("warning" as const),
      source: "expense" as const,
      subject: expense.description,
      title:
        expense.due_date < today
          ? `Despesa vencida: ${expense.description}`
          : expense.due_date === today
            ? `Despesa vence hoje: ${expense.description}`
            : `Despesa próxima: ${expense.description}`,
    })),
    ...(domains ?? []).map((domain) => {
      // Sem cliente, o domínio é da própria empresa (o site, um domínio reservado).
      const owner = ownerLabel(
        domain.clients?.name ?? "Domínio da empresa",
        domain.client_entities?.display_name,
      );
      return {
        date: domain.expires_on,
        href: `/dominios?focus=${domain.id}` as Route,
        id: `domain-${domain.id}`,
        meta: `${owner} · ${formatDatePtBr(domain.expires_on)}`,
        owner,
        recordId: domain.id,
        renewalExpenseId: renewalExpenses.get(domain.id)?.id ?? null,
        severity: domain.expires_on <= today ? ("danger" as const) : ("warning" as const),
        source: "domain" as const,
        subject: domain.domain,
        title:
          domain.expires_on < today
            ? `Domínio expirado: ${domain.domain}`
            : domain.expires_on === today
              ? `Domínio expira hoje: ${domain.domain}`
              : `Domínio ${dueLabel(domain.expires_on, today)}: ${domain.domain}`,
      };
    }),
    ...(adjustments ?? []).map((service) => ({
      date: service.next_adjustment_date!,
      // Leva ao cartão do serviço que vence o reajuste, não à ficha inteira.
      href: `/clientes/${service.client_id}?focus=service-${service.id}#servicos` as Route,
      id: `adjustment-${service.id}`,
      meta: `${service.clients?.name ?? "Cliente"} · ${formatDatePtBr(service.next_adjustment_date)}`,
      severity: service.next_adjustment_date! < today ? ("danger" as const) : ("warning" as const),
      owner: service.clients?.name ?? null,
      source: "adjustment" as const,
      subject: `Reajuste de ${service.name}`,
      title:
        service.next_adjustment_date! < today
          ? `Reajuste pendente: ${service.name}`
          : `Revisar reajuste: ${service.name}`,
    })),
  ];

  items.sort((left, right) => {
    if (left.severity !== right.severity) return left.severity === "danger" ? -1 : 1;
    if (left.date !== right.date) return left.date < right.date ? -1 : 1;
    return left.title.localeCompare(right.title, "pt-BR");
  });
  return {
    items,
    /** Lembretes avulsos, reajustes e relatórios: não vencem como cobrança, não são "atraso". */
    reminders:
      (manualCount ?? 0) + (adjustmentCount ?? 0) + reportItems.length + productItems.length,
    /** Cobranças sem data prevista: pendentes, mas sem prazo, então também não são "atraso". */
    undated: Math.max(0, (undatedCount ?? 0) - hiddenPausedUndated),
    total:
      Math.max(0, (chargeCount ?? 0) - hiddenPausedCharges) +
      Math.max(0, (undatedCount ?? 0) - hiddenPausedUndated) +
      (expenseCount ?? 0) +
      (domainCount ?? 0) +
      (adjustmentCount ?? 0) +
      (manualCount ?? 0) +
      reportItems.length +
      productItems.length,
  };
});

/**
 * Começa a buscar os alertas assim que a página tem o contexto, em paralelo com as consultas
 * dela. Sem isso o sino só começava depois de a página inteira carregar, porque o AccountShell
 * é renderizado por último. O `cache` faz o AccountShell reaproveitar a mesma busca.
 */
export function preloadAttentionItems(
  context: Awaited<ReturnType<typeof requireWorkspaceContext>>,
) {
  getAttentionItems(context).catch(() => {});
}
