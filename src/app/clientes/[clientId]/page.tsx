import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { AccountShell } from "@/app/_components/account-shell";
import { ChargeRow, chargeListColumns, chargeListLabels } from "@/app/cobrancas/charge-row";
import { Money } from "@/components/ui/money";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FocusRecord } from "@/components/ui/focus-record";
import { FormPanel } from "@/components/ui/form-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { Icon } from "@/components/ui/icon";
import { OpenPanelLink } from "@/components/ui/open-panel-link";
import { RecordList } from "@/components/ui/record-row";
import { clientEntityTypeLabel } from "@/features/clients/entity-schemas";
import { formatClientAddress, formatTaxId, readClientAddress } from "@/features/clients/fiscal";
import { readClientLinks } from "@/features/clients/schemas";
import { clientStatusInfo, isBillableClientStatus } from "@/features/clients/status";
import { ClientStatusChip } from "@/features/clients/status-chip";
import { toFiscalDocumentKind } from "@/features/documents/fiscal-document";
import { alertDeadline, alertRecurrences } from "@/features/alerts/board";
import { formatDatePtBr, isoDateInTimeZone, isoDateOfInstant } from "@/features/mvp/format";
import {
  buildManualReminder,
  loadManualReminderSources,
} from "@/features/whatsapp/manual-reminder";
import { type BillingFrequency } from "@/features/mvp/recurrence";
import { ownRevenue } from "@/features/mvp/schemas";
import { preloadAttentionItems } from "@/features/alerts/attention";
import { getInitials } from "@/lib/profile/initials";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { deleteManualAlert, resolveManualAlert } from "@/app/alertas/actions";

import { archiveClient, deleteClient, restoreClient } from "../actions";
import { ClientStatusMessage } from "../status-message";
import { ChargeForm } from "./charge-form";
import { ClientChargeHistory } from "./client-charge-history";
import { ClientContactsSection } from "./contacts-section";
import { ClientContractsSection } from "./contracts-section";
import { ClientReportsCard } from "./reports-card";
import { ClientWhatsAppCard } from "./whatsapp-card";
import { ConsolidateClientPanel } from "./consolidate-client-panel";
import { TransferClientPanel } from "./transfer-client-panel";
import { ServiceApplicationForm } from "./service-application-form";
import { ServiceCard } from "./service-card";
import { ClientStatusSwitcher } from "./status-switcher";
import { BulkSettleButton } from "./bulk-settle-button";

/** Linhas do histórico carregadas na ficha; o restante fica em Cobranças. */
const historyLimit = 150;

export const metadata: Metadata = { title: "Detalhes do cliente" };

function serviceDuration(startDate: string, endedAt: string | null) {
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = endedAt ? new Date(endedAt) : new Date();
  const months = Math.max(
    0,
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth(),
  );
  if (months < 1) return "Menos de 1 mês";
  if (months < 12) return `${months} ${months === 1 ? "mês" : "meses"}`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return `${years} ${years === 1 ? "ano" : "anos"}${rest ? ` e ${rest} ${rest === 1 ? "mês" : "meses"}` : ""}`;
}

export default async function ClientDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{
    action?: string;
    entity?: string;
    focus?: string;
    serviceId?: string;
    status?: string;
    tab?: string;
  }>;
}) {
  const [{ clientId: rawClientId }, parameters, context] = await Promise.all([
    params,
    searchParams,
    requireWorkspaceContext(),
  ]);
  preloadAttentionItems(context);
  const clientId = z.string().uuid().safeParse(rawClientId);
  if (!clientId.success) notFound();
  const defaultServiceId = z.string().uuid().safeParse(parameters.serviceId);
  const requestedEntityId = z.string().uuid().safeParse(parameters.entity);
  const openChargeForm = parameters.action === "new-charge" || defaultServiceId.success;
  const openServiceForm = parameters.action === "new-service";

  const [
    { data: client, error },
    { data: services, error: servicesError },
    { data: catalog, error: catalogError },
    { data: charges },
    { data: pendingCharges },
    { data: entityRows },
    { data: domainRows },
    { data: expenseRows },
    { data: otherClients },
    { data: clientAlerts },
    { data: contactRows },
    { data: contractRows, error: contractsError },
    { data: adjustmentPlanRows },
  ] = await Promise.all([
    context.supabase
      .from("clients")
      .select(
        "id, name, trade_name, tax_id, responsible_name, address_json, email, phone, website, links, commercial_status, notes, details, commission_threshold, commission_rate, archived_at",
      )
      .eq("id", clientId.data)
      .eq("workspace_id", context.workspaceId)
      .single(),
    context.supabase
      .from("client_services")
      .select(
        "id, name, description, list_price, discount_type, discount_value, company_revenue, media_budget, additional_fee, additional_fee_is_revenue, billing_type, installment_count, promotional_price, promotional_cycles, promotional_cycles_used, start_date, next_due_date, adjustment_interval_months, adjustment_rate, next_adjustment_date, ended_at, status, notes, client_entity_id, service_id",
      )
      .eq("client_id", clientId.data)
      .eq("workspace_id", context.workspaceId)
      .order("created_at", { ascending: false }),
    context.supabase
      .from("services")
      .select(
        "id, name, description, default_price, default_billing_type, default_adjustment_interval_months, default_adjustment_rate",
      )
      .eq("workspace_id", context.workspaceId)
      .eq("active", true)
      .is("archived_at", null)
      .order("name"),
    // Histórico inteiro, em páginas: os totais recebido/pendente e o impacto da exclusão de
    // cada serviço somam todas as cobranças, e o PostgREST corta cada pedido em 1.000.
    fetchAllRows((from, to) =>
      context.supabase
        .from("charges")
        .select(
          "id, client_service_id, client_entity_id, description, notes, company_revenue, media_budget, additional_fee, additional_fee_is_revenue, gross_total, status, due_date, created_at, paid_at, payment_method, delay_reason, cancel_reason, cancel_reason_code, fiscal_documents(id, kind, created_at, mime_type, size_bytes)",
        )
        .eq("client_id", clientId.data)
        .eq("workspace_id", context.workspaceId)
        .order("due_date", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    // Todas as pendentes: "Receber vencidas" e o filtro por empresa não podem ver uma lista cortada.
    fetchAllRows((from, to) =>
      context.supabase
        .from("charges")
        .select(
          "id, client_service_id, description, notes, due_date, created_at, company_revenue, media_budget, additional_fee, additional_fee_is_revenue, gross_total, status, client_entity_id",
        )
        .eq("client_id", clientId.data)
        .eq("workspace_id", context.workspaceId)
        .eq("status", "pending")
        .order("due_date", { ascending: true })
        .order("id")
        .range(from, to),
    ),
    context.supabase
      .from("client_entities")
      .select("id, display_name, entity_type, status, archived_at")
      .eq("client_id", clientId.data)
      .eq("workspace_id", context.workspaceId)
      .order("display_name"),
    context.supabase
      .from("domains")
      .select("id, client_entity_id")
      .eq("client_id", clientId.data)
      .eq("workspace_id", context.workspaceId),
    fetchAllRows((from, to) =>
      context.supabase
        .from("expenses")
        .select("id, client_entity_id, amount")
        .eq("client_id", clientId.data)
        .eq("workspace_id", context.workspaceId)
        .order("id")
        .range(from, to),
    ),
    // Destinos de transferência e consolidação: todos, senão parte dos clientes nunca aparece.
    fetchAllRows((from, to) =>
      context.supabase
        .from("clients")
        .select("id, name, trade_name, commercial_status")
        .eq("workspace_id", context.workspaceId)
        .neq("id", clientId.data)
        .is("archived_at", null)
        .order("name")
        .order("id")
        .range(from, to),
    ),
    // Lembretes avulsos vinculados a este cliente: é para cá que "Abrir cliente" da central leva.
    context.supabase
      .from("manual_alerts")
      .select("id, title, due_on, severity, recurrence")
      .eq("client_id", clientId.data)
      .eq("workspace_id", context.workspaceId)
      .eq("state", "open")
      .order("due_on")
      .limit(20),
    // Contatos adicionais ativos; os arquivados ficam só no histórico.
    context.supabase
      .from("client_contacts")
      .select("id, name, role, email, phone")
      .eq("client_id", clientId.data)
      .eq("workspace_id", context.workspaceId)
      .is("archived_at", null)
      .order("created_at")
      .limit(50),
    // Contratos ativos; o caminho do anexo não sai do servidor, só se há anexo.
    context.supabase
      .from("client_contracts")
      .select(
        "id, title, starts_on, ends_on, minimum_term, termination_fee, auto_renews, notes, document_path",
      )
      .eq("client_id", clientId.data)
      .eq("workspace_id", context.workspaceId)
      .is("archived_at", null)
      .order("starts_on", { ascending: false })
      .limit(20),
    // À parte e sem derrubar a ficha: o modo do reajuste chegou depois das outras colunas.
    context.supabase
      .from("client_services")
      .select("id, adjustment_repeats, adjustment_target_price")
      .eq("client_id", clientId.data)
      .eq("workspace_id", context.workspaceId),
  ]);
  const adjustmentPlans = new Map((adjustmentPlanRows ?? []).map((row) => [row.id, row]));
  // Falha de consulta não é "cliente inexistente": virar 404 escondeu que a coluna nova ainda
  // não estava no banco. O erro sobe para error.tsx, que mostra a mensagem genérica.
  if (error || servicesError || catalogError) {
    throw new Error("Não foi possível carregar a ficha do cliente.");
  }
  if (!client) notFound();

  const statusInfo = clientStatusInfo(client.archived_at ? "archived" : client.commercial_status);
  const archived = Boolean(client.archived_at);
  const clientLinks = readClientLinks(client.links);
  const addressLines = formatClientAddress(readClientAddress(client.address_json));
  const billable = isBillableClientStatus(client.commercial_status) && !archived;
  const today = isoDateInTimeZone(context.workspaceTimezone);
  // O adicional declarado como receita entra aqui; como repasse, não (ADR-0018). Antes
  // ele ficava de fora dos dois casos, e o total do cliente nunca fechava com o painel.
  const earned = (charges ?? [])
    .filter((charge) => charge.status === "paid")
    .reduce((total, charge) => total + ownRevenue(charge), 0);
  const pending = (charges ?? [])
    .filter((charge) => charge.status === "pending")
    .reduce((total, charge) => total + ownRevenue(charge), 0);
  // O card de cada serviço precisa saber o que a exclusão levaria junto, então os totais
  // são agrupados por serviço aqui, uma vez, em vez de refiltrar dentro do componente.
  const chargeTotals = new Map<
    string,
    { paidCharges: number; paidRevenue: number; pendingCharges: number }
  >();
  for (const charge of charges ?? []) {
    if (!charge.client_service_id) continue;
    const totals = chargeTotals.get(charge.client_service_id) ?? {
      paidCharges: 0,
      paidRevenue: 0,
      pendingCharges: 0,
    };
    if (charge.status === "paid") {
      totals.paidCharges += 1;
      totals.paidRevenue += ownRevenue(charge);
    } else if (charge.status === "pending") {
      totals.pendingCharges += 1;
    }
    chargeTotals.set(charge.client_service_id, totals);
  }
  const emptyTotals = { paidCharges: 0, paidRevenue: 0, pendingCharges: 0 };
  const catalogOptions = (catalog ?? []).map((service) => ({
    adjustmentIntervalMonths: service.default_adjustment_interval_months,
    adjustmentRate:
      service.default_adjustment_rate === null ? null : Number(service.default_adjustment_rate),
    billingType: service.default_billing_type as BillingFrequency,
    defaultPrice: Number(service.default_price),
    description: service.description,
    id: service.id,
    name: service.name,
  }));
  const clientReturnTo = `/clientes/${client.id}`;
  const chargeServices = (services ?? [])
    .filter((service) => service.status !== "ended")
    .map((service) => ({ id: service.id, name: service.name }));

  // Empresas/marcas do cliente (ADR-0020). O cadastro delas mora na edição do cliente;
  // aqui elas servem para recortar a ficha e para vincular novos lançamentos.
  const entities = entityRows ?? [];
  const activeEntities = entities.filter(
    (entity) => !entity.archived_at && entity.status !== "archived",
  );
  const entityNames = new Map(entities.map((entity) => [entity.id, entity.display_name]));
  // Tipo de cada serviço, para a linha da cobrança saber se pode ficar sem data e se é parcela.
  const serviceKinds = new Map(
    (services ?? []).map((service) => [
      service.id,
      { billingType: service.billing_type, installmentCount: service.installment_count },
    ]),
  );
  const entityOptions = activeEntities.map((entity) => ({
    clientId: client.id,
    id: entity.id,
    name: entity.display_name,
    typeLabel: clientEntityTypeLabel(entity.entity_type),
  }));
  // `?entity=` recorta a ficha sem esconder os totais consolidados do topo.
  const focusedEntityId =
    requestedEntityId.success && entityNames.has(requestedEntityId.data)
      ? requestedEntityId.data
      : null;
  // Serviços em andamento primeiro; encerrados e cancelados descem, na ordem em que chegaram.
  const visibleServices = (
    focusedEntityId
      ? (services ?? []).filter((service) => service.client_entity_id === focusedEntityId)
      : (services ?? [])
  ).toSorted((a, b) => Number(a.status !== "active") - Number(b.status !== "active"));
  // O histórico respeita o recorte de empresa/marca escolhido no topo da ficha.
  const historyCharges = (charges ?? []).filter(
    (charge) => !focusedEntityId || charge.client_entity_id === focusedEntityId,
  );
  const visiblePendingCharges = focusedEntityId
    ? (pendingCharges ?? []).filter((charge) => charge.client_entity_id === focusedEntityId)
    : (pendingCharges ?? []);
  const reminderSources = await loadManualReminderSources(
    context,
    visiblePendingCharges.map((charge) => ({ clientId: client.id, id: charge.id })),
  );
  // Mesma régua do selo "Vencida" da linha: venceu antes de hoje.
  // Sem data prevista (ADR-0032) nunca está vencida.
  const overdueCharges = visiblePendingCharges.flatMap((charge) =>
    charge.due_date !== null && charge.due_date < today
      ? [{ ...charge, due_date: charge.due_date }]
      : [],
  );
  const focusedExpenses = focusedEntityId
    ? (expenseRows ?? []).filter((expense) => expense.client_entity_id === focusedEntityId)
    : [];
  const focusedDomains = focusedEntityId
    ? (domainRows ?? []).filter((domain) => domain.client_entity_id === focusedEntityId)
    : [];
  const consolidationClients = (otherClients ?? []).map((entry) => ({
    id: entry.id,
    name: entry.name,
    status: entry.commercial_status,
    tradeName: entry.trade_name,
  })); // Totais de vencidas olham todas as pendentes, como "Já recebido" e "A receber".
  const overdueAll = (pendingCharges ?? []).filter(
    (charge) => charge.due_date !== null && charge.due_date < today,
  );
  const overdueTotal = overdueAll.reduce((total, charge) => total + ownRevenue(charge), 0);
  const activeServiceCount = (services ?? []).filter(
    (service) => service.status === "active",
  ).length;
  const hasClientData = Boolean(
    client.trade_name ||
    client.tax_id ||
    client.responsible_name ||
    addressLines.length ||
    client.email ||
    client.phone ||
    client.website ||
    clientLinks.length,
  );
  // A aba de abertura segue o pedido: link direto (`?tab=`), ação ou registro em foco. Sem
  // pedido explícito, a própria aba lembra a última seção usada nesta página.
  const focus = parameters.focus ?? "";
  const initialTab =
    parameters.tab ??
    (openServiceForm || focus.startsWith("service-")
      ? "servicos"
      : openChargeForm || focus.startsWith("history-")
        ? "cobrancas"
        : focus
          ? "resumo"
          : undefined);

  // Painel do resumo: o que entra a seguir, o que está rodando e o que aconteceu por último.
  const dayDiff = (date: string) =>
    Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  const nextCharge =
    visiblePendingCharges.find((charge) => charge.due_date !== null) ??
    visiblePendingCharges[0] ??
    null;
  const nextChargeDays = nextCharge?.due_date ? dayDiff(nextCharge.due_date) : null;
  const runningServices = visibleServices.filter((service) => service.status === "active");
  const recentCharges = historyCharges.slice(0, 5);
  const collectedShare = earned + pending > 0 ? Math.round((earned / (earned + pending)) * 100) : 0;
  const chargeState = (charge: {
    due_date: string | null;
    gross_total: number | string | null;
    status: string;
  }) =>
    charge.status === "paid"
      ? { icon: "check-circle" as const, label: "Paga", tone: "paid" }
      : charge.status === "cancelled"
        ? { icon: "x" as const, label: "Cancelada", tone: "cancelled" }
        : Number(charge.gross_total ?? 0) === 0
          ? // Cortesia em aberto não é dívida: mesma leitura da lista de cobranças.
            { icon: "info" as const, label: "A confirmar", tone: "cancelled" }
          : charge.due_date !== null && charge.due_date < today
            ? { icon: "alert-circle" as const, label: "Vencida", tone: "overdue" }
            : { icon: "calendar" as const, label: "Pendente", tone: "pending" };

  const overviewCards = (
    <div className="client-overview-grid">
      <section aria-labelledby="proxima-cobranca" className="overview-card">
        <h2 className="overview-card__title" id="proxima-cobranca">
          <Icon className="size-4" name="calendar" /> Próxima cobrança
        </h2>
        {nextCharge ? (
          <>
            <p className="overview-card__value">
              <Money value={Number(nextCharge.gross_total ?? 0)} />
            </p>
            <p className="overview-card__line">{nextCharge.description}</p>
            {(() => {
              const state = chargeState(nextCharge);
              return (
                <p className="overview-card__meta">
                  <span className={`charge-status charge-status--${state.tone}`}>
                    <Icon className="size-3.5" name={state.icon} /> {state.label}
                  </span>
                  {nextCharge.due_date ? (
                    <span>
                      {formatDatePtBr(nextCharge.due_date)}
                      {nextChargeDays === null
                        ? ""
                        : nextChargeDays === 0
                          ? " · hoje"
                          : nextChargeDays > 0
                            ? ` · em ${nextChargeDays} ${nextChargeDays === 1 ? "dia" : "dias"}`
                            : ` · há ${-nextChargeDays} ${nextChargeDays === -1 ? "dia" : "dias"}`}
                    </span>
                  ) : (
                    <span>Sem data prevista</span>
                  )}
                </p>
              );
            })()}
          </>
        ) : (
          <p className="overview-card__empty">
            <Icon className="size-4" name="check-circle" /> Nada a receber agora.
          </p>
        )}
      </section>

      <section aria-labelledby="servicos-rodando" className="overview-card">
        <h2 className="overview-card__title" id="servicos-rodando">
          <Icon className="size-4" name="briefcase" /> Serviços ativos
          <span className="overview-card__count">{runningServices.length}</span>
        </h2>
        {runningServices.length ? (
          <ul className="overview-list">
            {runningServices.slice(0, 4).map((service) => (
              <li key={service.id}>
                <span className="overview-list__main">
                  <strong>{service.name}</strong>
                  <small>{serviceDuration(service.start_date, service.ended_at)}</small>
                </span>
                <span className="overview-list__side">
                  {service.next_due_date
                    ? `Vence ${formatDatePtBr(service.next_due_date)}`
                    : "Sem próximo vencimento"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="overview-card__empty">
            <Icon className="size-4" name="info" /> Nenhum serviço em andamento.
          </p>
        )}
        {runningServices.length > 4 ? (
          <Link className="overview-card__link" href={`/clientes/${client.id}?tab=servicos`}>
            Ver os {runningServices.length} serviços
          </Link>
        ) : null}
      </section>

      <section aria-labelledby="atividade-recente" className="overview-card overview-card--wide">
        <h2 className="overview-card__title" id="atividade-recente">
          <Icon className="size-4" name="history" /> Histórico recente
        </h2>
        {recentCharges.length ? (
          <ul className="overview-list">
            {recentCharges.map((charge) => {
              const state = chargeState(charge);
              return (
                <li key={charge.id}>
                  <span className="overview-list__main">
                    <strong>{charge.description}</strong>
                    <small>
                      {charge.due_date ? formatDatePtBr(charge.due_date) : "Sem data prevista"}
                    </small>
                  </span>
                  <span className={`charge-status charge-status--${state.tone}`}>
                    <Icon className="size-3.5" name={state.icon} /> {state.label}
                  </span>
                  <span className="overview-list__amount" data-financial-value="">
                    <Money value={Number(charge.gross_total ?? 0)} />
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="overview-card__empty">
            <Icon className="size-4" name="receipt" /> Nenhuma cobrança ainda.
          </p>
        )}
      </section>
    </div>
  );

  const summaryTab = (
    <div className="grid gap-4">
      {overviewCards}
      {client.notes || client.details ? (
        <section className="panel-card" id="observacoes">
          <div className="section-heading mb-3">
            <span
              className={
                client.notes
                  ? "section-heading__icon bg-warning-soft text-warning"
                  : "section-heading__icon bg-brand-soft text-brand-strong"
              }
            >
              <Icon name={client.notes ? "info" : "file"} />
            </span>
            <div>
              <h2>Notas do cliente</h2>
              <p>O que ficar de olho e o que já foi combinado com ele.</p>
            </div>
          </div>
          <div className="grid gap-3">
            {client.notes ? (
              <div>
                <h3 className="client-notes__title">Atenção</h3>
                <p className="client-notes">{client.notes}</p>
              </div>
            ) : null}
            {client.details ? (
              <div id="descricao">
                <h3 className="client-notes__title">Descrição e acordos</h3>
                <p className="client-details">{client.details}</p>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      {visiblePendingCharges.length ? (
        <section className="client-tab-section" id="cobrancas-pendentes">
          <div className="section-heading mb-4">
            <span className="section-heading__icon bg-warning-soft text-warning">
              <Icon name="wallet" />
            </span>
            <div>
              <h2>Cobranças pendentes</h2>
              <p>Receba aqui sem sair da ficha do cliente.</p>
            </div>
            {overdueCharges.length > 1 ? (
              <div className="ml-auto">
                <BulkSettleButton
                  charges={overdueCharges.map((charge) => ({
                    amount: Number(charge.gross_total ?? 0),
                    description: charge.description,
                    dueDate: charge.due_date,
                    id: charge.id,
                  }))}
                  clientId={client.id}
                />
              </div>
            ) : null}
          </div>
          <RecordList columns={chargeListColumns} head={chargeListLabels}>
            {visiblePendingCharges.map((charge) => (
              <ChargeRow
                charge={{
                  additionalFee: charge.additional_fee,
                  additionalFeeIsRevenue: charge.additional_fee_is_revenue,
                  clientId: client.id,
                  clientServiceId: charge.client_service_id,
                  companyRevenue: charge.company_revenue,
                  createdAt: isoDateOfInstant(charge.created_at, context.workspaceTimezone),
                  description: charge.description,
                  dueDate: charge.due_date,
                  entityId: charge.client_entity_id,
                  entityName: charge.client_entity_id
                    ? entityNames.get(charge.client_entity_id)
                    : null,
                  grossTotal: charge.gross_total,
                  id: charge.id,
                  mediaBudget: charge.media_budget,
                  notes: charge.notes,
                  service: charge.client_service_id
                    ? serviceKinds.get(charge.client_service_id)
                    : null,
                  status: charge.status,
                }}
                context="client"
                entities={entityOptions}
                headingLevel={3}
                key={charge.id}
                returnTo={clientReturnTo}
                today={today}
                whatsapp={buildManualReminder(
                  {
                    clientId: client.id,
                    description: charge.description,
                    dueDate: charge.due_date,
                    grossTotal: charge.gross_total,
                    remindedAt: reminderSources.remindedAt.get(charge.id) ?? null,
                    status: charge.status,
                  },
                  reminderSources.contacts.get(client.id),
                  reminderSources.settings,
                  today,
                  context.workspaceTimezone,
                )}
              />
            ))}
          </RecordList>
          <p className="text-muted mt-3 text-sm">
            <Link
              className="inline-flex min-h-9 items-center gap-1 font-semibold hover:underline"
              href={`/cobrancas?clientId=${client.id}`}
            >
              Ver todas as cobranças deste cliente{" "}
              <Icon className="size-3.5" name="chevron-right" />
            </Link>
          </p>
        </section>
      ) : null}
      {visiblePendingCharges.length ? null : (
        <div className="empty-state">
          <span className="empty-state__icon">
            <Icon name="check-circle" />
          </span>
          <strong>Nada pendente</strong>
          <p>Este cliente está em dia. As próximas cobranças aparecem aqui.</p>
        </div>
      )}
      {clientAlerts?.length ? (
        <section className="panel-card" id="lembretes">
          <div className="section-heading mb-4">
            <span className="section-heading__icon bg-warning-soft text-warning">
              <Icon name="bell" />
            </span>
            <div>
              <h2>Lembretes deste cliente</h2>
              <p>Resolva ou exclua aqui mesmo. Para editar ou adiar, abra o lembrete na central.</p>
            </div>
            {archived ? null : (
              <Link
                className="button button--ghost button--small ml-auto"
                href={`/alertas?client=${client.id}#criar-alerta` as Route}
              >
                <Icon className="size-4" name="plus" /> Novo lembrete
              </Link>
            )}
          </div>
          <ul className="grid gap-2">
            {clientAlerts.map((alert) => {
              const deadline = alertDeadline(alert.due_on, today);
              const recurrence = alertRecurrences.find(({ value }) => value === alert.recurrence);
              return (
                <li className="client-reminder" key={alert.id}>
                  <span className="client-reminder__text">
                    <Icon className="size-4" name="bell" />
                    <span>
                      <strong>{alert.title}</strong> · {formatDatePtBr(alert.due_on)} ·{" "}
                      {deadline.label}
                      {alert.severity === "danger" ? " · Urgente" : ""}
                      {recurrence && recurrence.value !== "none" ? ` · ${recurrence.label}` : ""}
                    </span>
                  </span>
                  <span className="client-reminder__actions">
                    <form action={resolveManualAlert}>
                      <input name="id" type="hidden" value={alert.id} />
                      <input name="returnTo" type="hidden" value={`/clientes/${client.id}`} />
                      <button
                        aria-label={`Resolver ${alert.title}`}
                        className="service-action"
                        type="submit"
                      >
                        <Icon className="size-4" name="check" /> Resolver
                      </button>
                    </form>
                    <Link
                      aria-label={`Editar ${alert.title} na central de alertas`}
                      className="service-action"
                      href={`/alertas?focus=manual-${alert.id}` as Route}
                    >
                      <Icon className="size-4" name="edit" /> Editar
                    </Link>
                    <form action={deleteManualAlert}>
                      <input name="id" type="hidden" value={alert.id} />
                      <input name="returnTo" type="hidden" value={`/clientes/${client.id}`} />
                      <ConfirmDialog
                        className="service-action service-action--danger"
                        confirmLabel="Excluir alerta"
                        confirmation="O lembrete deixa de existir e, se ele se repete, a série para aqui. Para só tirá-lo da lista, use Resolver."
                        icon="trash"
                        label="Excluir"
                        title={`Excluir “${alert.title}”`}
                        triggerIcon="trash"
                      />
                    </form>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : archived ? null : (
        <p className="text-muted text-sm">
          <Link
            className="text-brand-strong inline-flex items-center gap-1 font-semibold hover:underline"
            href={`/alertas?client=${client.id}#criar-alerta` as Route}
          >
            <Icon className="size-4" name="bell" /> Criar um lembrete para este cliente
          </Link>
        </p>
      )}
    </div>
  );

  const servicesTab = (
    <section id="servicos">
      <div className="section-heading mb-4">
        <span className="section-heading__icon bg-violet-soft text-violet">
          <Icon name="briefcase" />
        </span>
        <div>
          <h2>Serviços</h2>
          <p>Ao aplicar um serviço, a cobrança correspondente é criada automaticamente.</p>
        </div>
      </div>

      {billable ? (
        <FormPanel
          defaultOpen={openServiceForm}
          description="Do catálogo ou personalizado para este cliente"
          id="adicionar-servico"
          title="Adicionar serviço"
        >
          <ServiceApplicationForm
            catalog={catalogOptions}
            clientId={client.id}
            defaultEntityId={focusedEntityId ?? undefined}
            entities={entityOptions}
          />
        </FormPanel>
      ) : (
        <p className="helper-note">
          <Icon className="size-4" name="info" />
          {archived ? (
            "Desarquive o cliente para voltar a aplicar serviços."
          ) : (
            <span>
              Clientes em <ClientStatusChip status={client.commercial_status} /> não recebem novos
              serviços. Mude a situação comercial para continuar.
            </span>
          )}
        </p>
      )}

      {visibleServices.length ? (
        <div className="service-grid mt-4">
          {visibleServices.map((service) => (
            <ServiceCard
              catalog={catalogOptions}
              clientId={client.id}
              duration={serviceDuration(service.start_date, service.ended_at)}
              entityName={
                service.client_entity_id
                  ? (entityNames.get(service.client_entity_id) ?? null)
                  : null
              }
              key={service.id}
              service={{
                additionalFee: Number(service.additional_fee),
                additionalFeeIsRevenue: service.additional_fee_is_revenue,
                adjustmentIntervalMonths: service.adjustment_interval_months,
                adjustmentRate:
                  service.adjustment_rate === null ? null : Number(service.adjustment_rate),
                adjustmentRepeats: adjustmentPlans.get(service.id)?.adjustment_repeats ?? true,
                adjustmentTargetPrice:
                  adjustmentPlans.get(service.id)?.adjustment_target_price == null
                    ? null
                    : Number(adjustmentPlans.get(service.id)?.adjustment_target_price),
                billingType: service.billing_type as BillingFrequency,
                catalogServiceId: service.service_id,
                description: service.description,
                discountType: service.discount_type as "fixed" | "none" | "percentage",
                discountValue: Number(service.discount_value),
                hasPayments: (chargeTotals.get(service.id)?.paidCharges ?? 0) > 0,
                id: service.id,
                installmentCount: service.installment_count,
                listPrice: Number(service.list_price),
                mediaBudget: Number(service.media_budget),
                name: service.name,
                nextAdjustmentDate: service.next_adjustment_date,
                nextDueDate: service.next_due_date,
                notes: service.notes,
                ...(chargeTotals.get(service.id) ?? emptyTotals),
                promotionalCycles: service.promotional_cycles,
                promotionalCyclesUsed: service.promotional_cycles_used,
                promotionalPrice:
                  service.promotional_price === null ? null : Number(service.promotional_price),
                startDate: service.start_date,
                status: service.status,
              }}
              today={today}
            />
          ))}
        </div>
      ) : (
        <div className="empty-state mt-4">
          <span className="empty-state__icon">
            <Icon name="briefcase" />
          </span>
          <strong>
            {focusedEntityId ? "Nenhum serviço nesta empresa/marca" : "Nenhum serviço ainda"}
          </strong>
          <p>
            {focusedEntityId
              ? "Os serviços vinculados a ela aparecem aqui."
              : "Adicione o primeiro para começar a gerar cobranças."}
          </p>
        </div>
      )}
    </section>
  );

  const chargesTab = (
    <div className="grid gap-4">
      {!archived ? (
        <section id="cobranca-avulsa">
          <FormPanel
            defaultOpen={openChargeForm}
            description="Para um valor fora dos serviços contratados"
            icon="receipt"
            id="nova-cobranca-avulsa"
            title="Nova cobrança avulsa"
            tone="warning"
          >
            {billable ? null : (
              <p className="helper-note mb-4">
                <Icon className="size-4" name="info" />
                <span>
                  Cliente em <ClientStatusChip status={client.commercial_status} />: a cobrança
                  avulsa ainda funciona, mas novos serviços ficam bloqueados até mudar a situação
                  comercial.
                </span>
              </p>
            )}
            <ChargeForm
              clientId={client.id}
              defaultEntityId={focusedEntityId ?? undefined}
              defaultServiceId={defaultServiceId.success ? defaultServiceId.data : undefined}
              entities={entityOptions}
              returnTo={clientReturnTo}
              savedCommission={
                client.commission_threshold !== null && client.commission_rate !== null
                  ? {
                      rate: Number(client.commission_rate),
                      threshold: Number(client.commission_threshold),
                    }
                  : null
              }
              services={chargeServices}
            />
          </FormPanel>
        </section>
      ) : null}
      {historyCharges.length ? (
        <section className="client-tab-section" id="historico-cobrancas">
          <div className="section-heading mb-4">
            <span className="section-heading__icon bg-violet-soft text-violet">
              <Icon name="history" />
            </span>
            <div>
              <h2>Histórico de cobranças</h2>
              <p>Tudo o que já foi cobrado deste cliente: pago, pendente e cancelado.</p>
            </div>
          </div>
          <ClientChargeHistory
            columns={chargeListColumns}
            entries={historyCharges.slice(0, historyLimit).map((charge) => ({
              id: charge.id,
              node: (
                <ChargeRow
                  charge={{
                    additionalFee: charge.additional_fee,
                    additionalFeeIsRevenue: charge.additional_fee_is_revenue,
                    cancelReason: charge.cancel_reason,
                    cancelReasonCode: charge.cancel_reason_code,
                    clientId: client.id,
                    clientServiceId: charge.client_service_id,
                    companyRevenue: charge.company_revenue,
                    delayReason: charge.delay_reason,
                    createdAt: isoDateOfInstant(charge.created_at, context.workspaceTimezone),
                    description: charge.description,
                    dueDate: charge.due_date,
                    entityId: charge.client_entity_id,
                    entityName: charge.client_entity_id
                      ? entityNames.get(charge.client_entity_id)
                      : null,
                    grossTotal: charge.gross_total,
                    id: charge.id,
                    mediaBudget: charge.media_budget,
                    notes: charge.notes,
                    documents: (charge.fiscal_documents ?? []).map((document) => ({
                      createdAt: isoDateOfInstant(document.created_at, context.workspaceTimezone),
                      id: document.id,
                      kind: toFiscalDocumentKind(document.kind),
                      mimeType: document.mime_type,
                      sizeBytes: document.size_bytes,
                    })),
                    paidAt: charge.paid_at
                      ? isoDateOfInstant(charge.paid_at, context.workspaceTimezone)
                      : null,
                    paymentMethod: charge.payment_method,
                    service: charge.client_service_id
                      ? serviceKinds.get(charge.client_service_id)
                      : null,
                    status: charge.status,
                  }}
                  anchorPrefix="history"
                  context="history"
                  entities={entityOptions}
                  headingLevel={3}
                  returnTo={clientReturnTo}
                  today={today}
                />
              ),
              revenue: ownRevenue(charge),
              search: `${charge.description} ${charge.notes ?? ""}`,
              status:
                charge.status === "paid" || charge.status === "cancelled"
                  ? charge.status
                  : "pending",
              // Sem data prevista agrupa pelo ano em que foi aberta.
              year: (
                charge.due_date ?? isoDateOfInstant(charge.created_at, context.workspaceTimezone)
              ).slice(0, 4),
            }))}
            head={chargeListLabels}
            hidden={Math.max(0, historyCharges.length - historyLimit)}
          />
        </section>
      ) : null}
      {historyCharges.length ? null : (
        <div className="empty-state">
          <span className="empty-state__icon">
            <Icon name="receipt" />
          </span>
          <strong>Nenhuma cobrança ainda</strong>
          <p>As cobranças dos serviços e as avulsas aparecem aqui.</p>
        </div>
      )}
    </div>
  );

  const profileTab = (
    <div className="grid gap-4">
      <section className="panel-card" id="dados">
        <div className="section-heading mb-4">
          <span className="section-heading__icon bg-brand-soft text-brand-strong">
            <Icon name="user" />
          </span>
          <div>
            <h2>Dados cadastrais</h2>
            <p>Identificação, endereço e canais de contato.</p>
          </div>
          {archived ? null : (
            <Link
              className="button button--ghost button--small ml-auto"
              href={`/clientes/${client.id}/editar`}
            >
              <Icon className="size-4" name="edit" /> Editar
            </Link>
          )}
        </div>
        {hasClientData ? (
          <dl className="client-detail-grid">
            {client.trade_name ? (
              <div>
                <dt>Razão social ou nome fantasia</dt>
                <dd>{client.trade_name}</dd>
              </div>
            ) : null}
            {client.tax_id ? (
              <div>
                <dt>{client.tax_id.length === 11 ? "CPF" : "CNPJ"}</dt>
                <dd className="tabular-nums">{formatTaxId(client.tax_id)}</dd>
              </div>
            ) : null}
            {client.responsible_name ? (
              <div>
                <dt>Responsável</dt>
                <dd>{client.responsible_name}</dd>
              </div>
            ) : null}
            {addressLines.length ? (
              <div>
                <dt>Endereço</dt>
                <dd>
                  {addressLines.map((line) => (
                    <span className="block" key={line}>
                      {line}
                    </span>
                  ))}
                </dd>
              </div>
            ) : null}
            {client.email ? (
              <div>
                <dt>E-mail</dt>
                <dd>
                  <a className="client-detail-link" href={`mailto:${client.email}`}>
                    {client.email}
                  </a>
                </dd>
              </div>
            ) : null}
            {client.phone ? (
              <div>
                <dt>Telefone</dt>
                <dd>
                  <a
                    className="client-detail-link"
                    href={`tel:${client.phone.replace(/[^+\d]/g, "")}`}
                  >
                    {client.phone}
                  </a>
                </dd>
              </div>
            ) : null}
            {client.website ? (
              <div>
                <dt>Site</dt>
                <dd>
                  <a
                    className="client-detail-link"
                    href={`https://${client.website}`}
                    rel="noreferrer noopener"
                    target="_blank"
                  >
                    {client.website} <Icon className="size-3.5" name="link" />
                  </a>
                </dd>
              </div>
            ) : null}
            {/* Os links extras do cadastro só apareciam no card da lista. */}
            {clientLinks.map((link) => (
              <div key={link.url}>
                <dt>{link.label}</dt>
                <dd>
                  <a
                    className="client-detail-link"
                    href={`https://${link.url}`}
                    rel="noreferrer noopener"
                    target="_blank"
                  >
                    {link.url} <Icon className="size-3.5" name="link" />
                  </a>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-muted text-sm">Sem dados cadastrados.</p>
        )}
      </section>
      <ClientContactsSection
        clientId={client.id}
        contacts={(contactRows ?? []).map((contact) => ({
          email: contact.email,
          id: contact.id,
          label: contact.role,
          name: contact.name,
          phone: contact.phone,
        }))}
        readOnly={archived}
      />

      <ClientContractsSection
        clientId={client.id}
        contracts={(contractRows ?? []).map((contract) => ({
          autoRenews: contract.auto_renews,
          endsOn: contract.ends_on,
          hasDocument: Boolean(contract.document_path),
          id: contract.id,
          minimumTerm: contract.minimum_term,
          notes: contract.notes,
          startsOn: contract.starts_on,
          terminationFee: contract.termination_fee,
          title: contract.title,
        }))}
        readOnly={archived}
        today={today}
        unavailable={Boolean(contractsError)}
      />
    </div>
  );

  const moreTab = (
    <div className="grid gap-4">
      <ClientReportsCard clientId={client.id} context={context} />
      {archived ? null : (
        <ClientWhatsAppCard
          clientId={client.id}
          clientName={client.name}
          clientPhone={client.phone}
        />
      )}
      {!archived ? (
        <section className="mt-4" id="opcoes-avancadas">
          <FormPanel
            description="Transferir, consolidar ou excluir este cliente"
            icon="settings"
            title="Opções avançadas do cliente"
          >
            <div className="action-list">
              <details className="action-row">
                <summary className="action-row__head">
                  <span className="action-row__icon">
                    <Icon className="size-4" name="swap" />
                  </span>
                  <span className="action-row__text">
                    <strong>Transferir dados para outro cliente</strong>
                    <small>
                      Move serviços, cobranças, despesas, domínios, contatos e empresas/marcas.
                    </small>
                  </span>
                  <Icon className="action-row__chevron size-4" name="chevron-down" />
                </summary>
                <div className="action-row__body">
                  <TransferClientPanel
                    clients={consolidationClients}
                    sourceClientId={client.id}
                    sourceClientName={client.name}
                  />
                </div>
              </details>
              <details className="action-row">
                <summary className="action-row__head">
                  <span className="action-row__icon">
                    <Icon className="size-4" name="merge" />
                  </span>
                  <span className="action-row__text">
                    <strong>Consolidar outro cliente aqui</strong>
                    <small>Transforma um cadastro antigo em empresa/marca de {client.name}.</small>
                  </span>
                  <Icon className="action-row__chevron size-4" name="chevron-down" />
                </summary>
                <div className="action-row__body">
                  <ConsolidateClientPanel
                    clients={consolidationClients}
                    targetClientId={client.id}
                    targetClientName={client.name}
                  />
                </div>
              </details>
              <div className="action-row">
                <div className="action-row__head">
                  <span className="action-row__icon" data-tone="danger">
                    <Icon className="size-4" name="trash" />
                  </span>
                  <span className="action-row__text">
                    <strong>Excluir definitivamente</strong>
                    <small>
                      Só funciona para clientes sem serviços, cobranças, despesas ou domínios.
                      Havendo histórico, arquive em vez de excluir.
                    </small>
                  </span>
                  <form action={deleteClient}>
                    <input name="clientId" type="hidden" value={client.id} />
                    <ConfirmDialog
                      className="button button--danger-outline button--small"
                      confirmLabel="Excluir cliente"
                      confirmation={`${client.name} sai do sistema para sempre, junto com os contatos cadastrados. Não há como desfazer.`}
                      icon="trash"
                      label="Excluir"
                      requiredPhrase={client.name}
                      title="Excluir cliente definitivamente"
                    />
                  </form>
                </div>
              </div>
            </div>
          </FormPanel>
        </section>
      ) : null}
    </div>
  );

  return (
    <AccountShell
      description="Serviços contratados, cobranças e o que este cliente já rendeu."
      title={client.name}
    >
      <ClientStatusMessage status={parameters.status} />
      <div className="page-toolbar">
        <Link className="button button--ghost button--small" href="/clientes">
          <Icon className="size-4" name="arrow-left" /> Clientes
        </Link>
        <div className="page-toolbar__actions">
          {archived ? null : (
            <Link className="button button--secondary" href={`/clientes/${client.id}/editar`}>
              <Icon className="size-4" name="edit" /> Editar cliente
            </Link>
          )}
          {/* Arquivar é a saída comum quando o relacionamento acaba: fica à vista, não escondido
              nas opções avançadas junto de transferir e excluir. */}
          {archived ? null : (
            <form action={archiveClient}>
              <input name="clientId" type="hidden" value={client.id} />
              <ConfirmDialog
                className="button button--secondary"
                confirmLabel="Arquivar cliente"
                confirmation="O cliente sai das listas do dia a dia e para de gerar alertas. Serviços, cobranças e histórico ficam guardados, e você pode desarquivar quando quiser."
                icon="archive"
                label="Arquivar"
                title={`Arquivar ${client.name}`}
                tone="default"
                triggerIcon="archive"
              />
            </form>
          )}
          {archived ? null : (
            <OpenPanelLink
              className="button button--secondary"
              href={`/clientes/${client.id}?action=new-charge#nova-cobranca-avulsa`}
              panelId="nova-cobranca-avulsa"
            >
              <Icon className="size-4" name="receipt" /> Nova cobrança
            </OpenPanelLink>
          )}
          {billable ? (
            <OpenPanelLink
              className="button button--primary"
              href={`/clientes/${client.id}?action=new-service#adicionar-servico`}
              panelId="adicionar-servico"
            >
              <Icon className="size-4" name="plus" /> Adicionar serviço
            </OpenPanelLink>
          ) : null}
        </div>
      </div>

      {archived ? (
        <section className="panel-card mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted flex flex-wrap items-center gap-2 text-sm">
            <ClientStatusChip status="archived" />
            <span>O histórico está preservado, mas ele não aparece na operação do dia a dia.</span>
          </p>
          <form action={restoreClient}>
            <input name="clientId" type="hidden" value={client.id} />
            <button className="button button--primary" type="submit">
              Desarquivar cliente
            </button>
          </form>
        </section>
      ) : null}

      <section className="panel-card client-hero">
        <div className="client-hero__top">
          <div className="client-hero__identity">
            <span aria-hidden="true" className="client-hero__avatar">
              {getInitials(client.name)}
            </span>
            <div className="min-w-0">
              <h2 className="client-hero__title">{client.trade_name ?? client.name}</h2>
              <p className="client-hero__status">{statusInfo.description}</p>
              {client.phone || client.email ? (
                <p className="client-hero__contacts">
                  {client.phone ? (
                    <a href={`tel:${client.phone.replace(/[^+\d]/g, "")}`}>
                      <Icon className="size-4" name="phone" /> {client.phone}
                    </a>
                  ) : null}
                  {client.email ? (
                    <a href={`mailto:${client.email}`}>
                      <Icon className="size-4" name="mail" /> {client.email}
                    </a>
                  ) : null}
                </p>
              ) : null}
            </div>
          </div>
          {archived ? (
            <span className={statusInfo.className}>
              <Icon className="size-3.5" name={statusInfo.icon} /> {statusInfo.label}
            </span>
          ) : (
            <ClientStatusSwitcher clientId={client.id} status={client.commercial_status} />
          )}
        </div>
        <div className="client-money">
          <div className="client-money__main">
            <p className="client-money__label">Já recebido</p>
            <p className="client-money__value">
              <Money value={earned} />
            </p>
            <div
              aria-label={`${collectedShare}% do total já recebido`}
              className="client-money__bar"
              role="img"
            >
              <span style={{ width: `${collectedShare}%` }} />
            </div>
            <p className="client-money__hint">
              {collectedShare}% recebido · <Money value={pending} /> a receber
            </p>
          </div>
          <dl className="client-money__stats">
            <div>
              <dt>
                <Icon className="size-4" name="wallet" /> A receber
              </dt>
              <dd>
                <Money value={pending} />
              </dd>
            </div>
            <div data-tone={overdueAll.length ? "danger" : undefined}>
              <dt>
                <Icon className="size-4" name={overdueAll.length ? "alert-circle" : "check"} />{" "}
                {overdueAll.length ? `Vencido · ${overdueAll.length}` : "Nada vencido"}
              </dt>
              <dd>
                <Money value={overdueTotal} />
              </dd>
            </div>
            <div>
              <dt>
                <Icon className="size-4" name="briefcase" /> Serviços ativos
              </dt>
              <dd>{activeServiceCount}</dd>
            </div>
          </dl>
        </div>
        {entities.length ? (
          <div className="entity-filter" id="empresas">
            <span className="entity-filter__label">
              <Icon className="size-4" name="building" /> Empresas e marcas
            </span>
            <nav aria-label="Filtrar a ficha por empresa ou marca" className="entity-filter__chips">
              <Link
                aria-current={focusedEntityId ? undefined : "true"}
                href={`/clientes/${client.id}`}
              >
                Tudo
              </Link>
              {activeEntities.map((entity) => (
                <Link
                  aria-current={focusedEntityId === entity.id ? "true" : undefined}
                  href={`/clientes/${client.id}?entity=${entity.id}`}
                  key={entity.id}
                >
                  {entity.display_name}
                </Link>
              ))}
            </nav>
            {archived ? null : (
              <Link
                className="entity-filter__manage"
                href={`/clientes/${client.id}/editar#empresas`}
              >
                Gerenciar
              </Link>
            )}
          </div>
        ) : null}

        {focusedEntityId ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-3" role="status">
            <Link
              className="helper-note"
              href={`/cobrancas?clientId=${client.id}&entity=${focusedEntityId}`}
            >
              <Icon className="size-4" name="receipt" /> Cobranças de{" "}
              {entityNames.get(focusedEntityId)}
            </Link>
            <Link
              className="helper-note"
              href={`/despesas?clientId=${client.id}&entity=${focusedEntityId}`}
            >
              <Icon className="size-4" name="wallet" /> {focusedExpenses.length} despesa(s) ·{" "}
              <Money
                value={focusedExpenses.reduce((total, item) => total + Number(item.amount), 0)}
              />
            </Link>
            <Link
              className="helper-note"
              href={`/dominios?clientId=${client.id}&entity=${focusedEntityId}`}
            >
              <Icon className="size-4" name="globe" /> {focusedDomains.length} domínio(s)
            </Link>
          </div>
        ) : null}
      </section>

      <SectionTabs
        initialTab={initialTab}
        label="Seções da ficha"
        tabs={[
          {
            content: summaryTab,
            count: visiblePendingCharges.length,
            countTone: overdueCharges.length ? "danger" : "neutral",
            icon: "dashboard",
            id: "resumo",
            label: "Resumo",
          },
          {
            content: servicesTab,
            count: visibleServices.length,
            icon: "briefcase",
            id: "servicos",
            label: "Serviços",
          },
          { content: chargesTab, icon: "receipt", id: "cobrancas", label: "Cobranças" },
          { content: profileTab, icon: "user", id: "cadastro", label: "Cadastro" },
          { content: moreTab, icon: "settings", id: "mais", label: "Mais" },
        ]}
      />
      <FocusRecord targetId={parameters.focus} />
    </AccountShell>
  );
}
