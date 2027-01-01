import type { Route } from "next";
import Link from "next/link";

import { deleteOperationalRecord, deletePaidFinancialRecord } from "@/app/_actions/mvp";
import { Money } from "@/components/ui/money";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { ClientEntityOption } from "@/components/ui/form-controls";
import {
  FiscalDocumentPanel,
  type FiscalDocumentItem,
} from "@/components/ui/fiscal-document-panel";
import { Icon } from "@/components/ui/icon";
import { RecordCell, RecordRow, type RecordTone } from "@/components/ui/record-row";
import { daysBetween, formatCurrency, formatDatePtBr } from "@/features/mvp/format";
import { cancellationReasons, ownRevenue } from "@/features/mvp/schemas";
import { joinNames } from "@/lib/text/join-names";

import { CancelChargeForm } from "./cancel-charge-form";
import { DelayReasonForm } from "./delay-reason-form";
import { EditChargeButton } from "./edit-charge-button";
import { PaymentDateCorrection } from "./payment-date-correction";
import { SettleChargeButton } from "./settle-charge-button";
import { WhatsAppReminderButton, type WhatsAppReminderData } from "./whatsapp-reminder-button";

const cancellationLabels = new Map<string, string>(cancellationReasons.map(([v, l]) => [v, l]));

const statusLabels = {
  cancelled: "Cancelada",
  overdue: "Vencida",
  paid: "Paga",
  pending: "Pendente",
} as const;

const statusIcons = {
  cancelled: "x",
  overdue: "alert-circle",
  paid: "check-circle",
  pending: "calendar",
} as const;

const tones: Record<keyof typeof statusLabels, RecordTone> = {
  cancelled: "muted",
  overdue: "danger",
  paid: "positive",
  pending: "warning",
};

/** Colunas da lista de cobranças em tela larga; a lista e as linhas usam a mesma medida. */
export const chargeListColumns = "minmax(0, 1fr) 7.5rem 6.25rem 8.5rem 11rem 1rem";
export const chargeListLabels = ["Cobrança", "Vencimento", "Situação", "Valor", "", ""];

export type ChargeRowData = {
  additionalFee: number | string;
  additionalFeeIsRevenue: boolean;
  cancelReason?: string | null;
  cancelReasonCode?: string | null;
  clientId: string;
  clientName?: string | null;
  /** Serviço que gerou a cobrança; ausente nas avulsas. */
  clientServiceId?: string | null;
  companyRevenue: number | string;
  /** Dia em que a cobrança foi aberta, mostrado quando ela não tem data prevista. */
  createdAt?: string | null;
  delayReason?: string | null;
  description: string;
  documents?: FiscalDocumentItem[];
  /** Nulo: sem data prevista (ADR-0032). Nunca vence; segue pendente até ser paga. */
  dueDate: string | null;
  /** Empresa/marca vinculada, para a edição oferecer a troca. */
  entityId?: string | null;
  entityName?: string | null;
  grossTotal: number | string | null;
  id: string;
  mediaBudget: number | string;
  notes?: string | null;
  paidAt?: string | null;
  paymentMethod?: string | null;
  /** Receita de produto próprio (ADR-0043): não tem cliente nem recibo. */
  productId?: string | null;
  /** Serviço que gerou a cobrança: decide se ela pode ficar sem data e se é parcela. */
  service?: { billingType: string; installmentCount: number } | null;
  status: string;
};

/**
 * Uma cobrança em uma linha: o essencial à vista e a ação principal a um clique. O que é
 * consulta ou correção (composição do valor, motivo do atraso, nota fiscal, cancelar e
 * excluir) fica nos detalhes, que abrem ao clicar na linha.
 */
export function ChargeRow({
  charge,
  anchorPrefix = "charge",
  context = "list",
  defaultOpen = false,
  entities,
  headingLevel = 2,
  returnTo,
  today,
  whatsapp = null,
}: {
  charge: ChargeRowData;
  /** Na ficha do cliente o nome dele é redundante e a exclusão volta para a ficha. */
  /** Prefixo do id da linha, para a mesma cobrança poder aparecer em duas listas da página. */
  anchorPrefix?: string;
  context?: "client" | "history" | "list";
  defaultOpen?: boolean;
  /** Empresas/marcas ativas, para trocar o vínculo ao editar. */
  entities?: ClientEntityOption[];
  headingLevel?: 2 | 3;
  returnTo: string;
  today: string;
  /** Lembrete manual pelo WhatsApp (ADR-0037); ausente quando não há o que cobrar. */
  whatsapp?: WhatsAppReminderData | null;
}) {
  const status =
    charge.status === "pending" && charge.dueDate !== null && charge.dueDate < today
      ? "overdue"
      : charge.status in statusLabels
        ? (charge.status as keyof typeof statusLabels)
        : "pending";
  const gross = Number(charge.grossTotal ?? 0);
  const revenue = ownRevenue({
    additional_fee: charge.additionalFee,
    additional_fee_is_revenue: charge.additionalFeeIsRevenue,
    company_revenue: charge.companyRevenue,
  });
  const owner =
    context !== "list"
      ? (charge.entityName ?? null)
      : joinNames([charge.clientName ?? "Cliente", charge.entityName], charge.description);
  const amountLabel = gross === 0 ? "Cortesia" : formatCurrency(gross);
  // Ciclo de R$ 0 em aberto não é dívida: "Vencida" em vermelho alarmava sem haver o que cobrar.
  const courtesyOpen = gross === 0 && (status === "pending" || status === "overdue");
  const lateDays =
    status === "overdue" && !courtesyOpen && charge.dueDate
      ? daysBetween(charge.dueDate, today)
      : 0;
  const statusLabel = courtesyOpen ? "A confirmar" : statusLabels[status];
  // Sem saber o tipo do serviço, vale o mais restrito: ciclo recorrente sempre tem data.
  const recurring = Boolean(
    charge.clientServiceId && (charge.service?.billingType ?? "monthly") !== "single",
  );
  // Parcela de venda única: excluir pode levar junto as demais pendentes (ADR-0033).
  const installment =
    charge.status === "pending" &&
    charge.service?.billingType === "single" &&
    charge.service.installmentCount > 1;
  const tone = courtesyOpen ? "muted" : tones[status];

  return (
    <RecordRow
      amount={amountLabel}
      amountIsMoney={gross !== 0}
      amountNote={gross !== revenue ? `receita ${formatCurrency(revenue)}` : undefined}
      cells={
        charge.dueDate ? (
          <RecordCell
            label="Vencimento"
            note={lateDays > 0 ? `há ${lateDays} ${lateDays === 1 ? "dia" : "dias"}` : undefined}
          >
            {formatDatePtBr(charge.dueDate)}
          </RecordCell>
        ) : (
          <RecordCell
            label="Vencimento"
            note={charge.createdAt ? `desde ${formatDatePtBr(charge.createdAt)}` : undefined}
            noteTone="muted"
          >
            Sem data
          </RecordCell>
        )
      }
      defaultOpen={defaultOpen}
      headingLevel={headingLevel}
      id={`${anchorPrefix}-${charge.id}`}
      quickAction={
        charge.status === "pending" && context !== "history" ? (
          <>
            {whatsapp && !courtesyOpen ? (
              <WhatsAppReminderButton
                chargeId={charge.id}
                description={charge.description}
                reminder={whatsapp}
              />
            ) : null}
            <SettleChargeButton
              amountLabel={amountLabel}
              chargeId={charge.id}
              courtesy={gross === 0}
              description={charge.description}
              returnTo={returnTo}
            />
          </>
        ) : null
      }
      status={
        <span className={`charge-status charge-status--${courtesyOpen ? "cancelled" : status}`}>
          <Icon
            aria-hidden="true"
            className="size-3.5"
            name={courtesyOpen ? "info" : statusIcons[status]}
          />
          {statusLabel}
        </span>
      }
      subtitle={owner}
      title={charge.description}
      tone={tone}
    >
      <dl className="record-facts">
        <div>
          <dt>Receita própria</dt>
          <dd>
            <Money value={charge.companyRevenue} />
          </dd>
        </div>
        <div>
          <dt>Verba de mídia</dt>
          <dd>
            <Money value={charge.mediaBudget} />
          </dd>
        </div>
        <div>
          <dt>
            Adicional
            {Number(charge.additionalFee) > 0 && !charge.additionalFeeIsRevenue ? " (repasse)" : ""}
          </dt>
          <dd>
            <Money value={charge.additionalFee} />
          </dd>
        </div>
        <div>
          <dt>Total bruto</dt>
          <dd className="font-black">{amountLabel}</dd>
        </div>
        {charge.paidAt ? (
          <div>
            <dt>Pagamento</dt>
            <dd>
              {formatDatePtBr(charge.paidAt)}
              {charge.paymentMethod ? ` · ${charge.paymentMethod}` : ""}
            </dd>
          </div>
        ) : null}
      </dl>
      {charge.notes ? <p className="service-note">{charge.notes}</p> : null}
      {charge.status === "pending" && whatsapp?.remindedLabel ? (
        <div className="delay-reason-note">
          <Icon className="size-4" name="send" />
          <span>
            <strong>Lembrete no WhatsApp:</strong> enviado {whatsapp.remindedLabel}
          </span>
        </div>
      ) : null}

      {status === "overdue" ? (
        charge.delayReason ? (
          <div className="delay-reason-note">
            <Icon className="size-4" name="history" />
            <span>
              <strong>Motivo registrado:</strong> {charge.delayReason}
            </span>
          </div>
        ) : (
          <DelayReasonForm chargeId={charge.id} returnTo={returnTo} />
        )
      ) : null}

      {charge.status === "cancelled" && charge.cancelReason ? (
        <div className="delay-reason-note">
          <Icon className="size-4" name="x" />
          <span>
            <strong>{cancellationLabels.get(charge.cancelReasonCode ?? "") ?? "Cancelada"}:</strong>{" "}
            {charge.cancelReason}
          </span>
        </div>
      ) : null}

      {charge.status === "paid" ? (
        <>
          {charge.paidAt ? (
            <PaymentDateCorrection
              paidOn={charge.paidAt}
              recordId={charge.id}
              returnTo={returnTo}
            />
          ) : null}
          <FiscalDocumentPanel
            documents={(charge.documents ?? []).filter((item) => item.kind === "payment_proof")}
            entityId={charge.id}
            entityType="charge"
            kind="payment_proof"
            returnTo={returnTo}
          />
          <FiscalDocumentPanel
            documents={(charge.documents ?? []).filter((item) => item.kind === "invoice")}
            entityId={charge.id}
            entityType="charge"
            returnTo={returnTo}
          />
        </>
      ) : null}

      <div className="record-actions">
        {charge.productId ? (
          <Link className="service-action" href={`/produtos/${charge.productId}` as Route}>
            <Icon className="size-4" name="trend-up" /> Ver produto
          </Link>
        ) : context === "list" ? (
          <Link className="service-action" href={`/clientes/${charge.clientId}`}>
            <Icon className="size-4" name="user" /> Ver cliente
          </Link>
        ) : (
          <Link className="service-action" href={`/cobrancas?focus=${charge.id}`}>
            <Icon className="size-4" name="receipt" /> Ver em Cobranças
          </Link>
        )}
        {charge.status === "paid" && gross > 0 && !charge.productId ? (
          <Link className="service-action" href={`/cobrancas/${charge.id}/recibo` as Route}>
            <Icon className="size-4" name="file" /> Recibo
          </Link>
        ) : null}
        {charge.status === "pending" ? (
          <EditChargeButton
            charge={{
              additionalFee: charge.additionalFee,
              additionalFeeIsRevenue: charge.additionalFeeIsRevenue,
              clientEntityId: charge.entityId,
              clientId: charge.clientId,
              clientServiceId: charge.clientServiceId,
              companyRevenue: charge.companyRevenue,
              description: charge.description,
              dueDate: charge.dueDate,
              id: charge.id,
              mediaBudget: charge.mediaBudget,
              notes: charge.notes,
              recurring,
            }}
            entities={entities}
            returnTo={returnTo}
          />
        ) : null}
        {charge.status === "pending" && context === "list" ? (
          <CancelChargeForm
            chargeId={charge.id}
            description={charge.description}
            fromService={Boolean(charge.clientServiceId)}
            returnTo={returnTo}
          />
        ) : null}
        {charge.status === "paid" ? (
          <form action={deletePaidFinancialRecord}>
            <input name="id" type="hidden" value={charge.id} />
            <input name="recordType" type="hidden" value="charge" />
            <input name="returnTo" type="hidden" value={returnTo} />
            <ConfirmDialog
              className="service-action service-action--danger"
              confirmLabel="Excluir cobrança paga"
              confirmation="A receita sai da visão geral e do histórico. Notas fiscais anexadas são removidas. Esta ação é irreversível."
              holdSeconds={3}
              icon="trash"
              label="Excluir paga"
              title={charge.description}
              triggerIcon="trash"
            />
          </form>
        ) : (
          <form action={deleteOperationalRecord}>
            <input
              name="clientId"
              type="hidden"
              value={context === "list" ? "" : charge.clientId}
            />
            <input name="id" type="hidden" value={charge.id} />
            <input name="recordType" type="hidden" value="charge" />
            <input name="returnTo" type="hidden" value={returnTo} />
            <ConfirmDialog
              choice={
                installment
                  ? {
                      label: "O que excluir",
                      name: "scope",
                      options: [
                        { confirmLabel: "Excluir parcela", label: "Só esta parcela", value: "one" },
                        {
                          confirmLabel: "Excluir parcelas pendentes",
                          label: "Todas as parcelas pendentes",
                          value: "installments",
                        },
                      ],
                    }
                  : undefined
              }
              className="service-action service-action--danger"
              confirmLabel="Excluir cobrança"
              confirmation={
                charge.status === "cancelled"
                  ? "A cobrança cancelada some do sistema sem deixar registro."
                  : installment
                    ? "Exclua só esta parcela ou todas as pendentes desta venda, de uma vez. Parcelas pagas continuam no histórico; se nada foi pago, o serviço sai junto. Para manter registro, prefira cancelar."
                    : "A cobrança some do sistema sem deixar registro. Se ela existiu de verdade, prefira cancelar para manter o histórico."
              }
              icon="trash"
              label="Excluir"
              title={charge.description}
              triggerIcon="trash"
            />
          </form>
        )}
      </div>
    </RecordRow>
  );
}
