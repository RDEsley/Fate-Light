"use client";

import { useState } from "react";

import {
  deleteClientService,
  restoreServiceCycle,
  restoreSingleServiceCharges,
  setClientServiceState,
} from "@/app/_actions/mvp";
import { completeServiceAdjustment } from "@/app/_actions/client-services";
import { Money } from "@/components/ui/money";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon, type IconName } from "@/components/ui/icon";
import { addDays, formatDatePtBr, formatPercent } from "@/features/mvp/format";
import { billingFrequencyLabel } from "@/features/mvp/recurrence";
import {
  currentServiceOwnRevenue,
  discountedPrice,
  promotionalStatusLabel,
} from "@/features/mvp/service-pricing";
import { countLabel } from "@/lib/text/count-label";

import {
  ServiceApplicationForm,
  type CatalogServiceOption,
  type ClientServiceValues,
} from "./service-application-form";

const stateBadges: Record<string, { className: string; icon: IconName; label: string }> = {
  active: {
    className: "service-state service-state--active",
    icon: "check",
    label: "Ativo",
  },
  paused: {
    className: "service-state service-state--paused",
    icon: "pause",
    label: "Pausado",
  },
  ended: {
    className: "service-state service-state--ended",
    icon: "archive",
    label: "Encerrado",
  },
};

function StateForm({
  clientId,
  icon,
  label,
  serviceId,
  state,
}: {
  clientId: string;
  icon: IconName;
  label: string;
  serviceId: string;
  state: "active" | "paused" | "ended";
}) {
  return (
    <form action={setClientServiceState}>
      <input name="clientId" type="hidden" value={clientId} />
      <input name="id" type="hidden" value={serviceId} />
      <input name="state" type="hidden" value={state} />
      <button className="service-action" type="submit">
        <Icon className="size-4" name={icon} /> {label}
      </button>
    </form>
  );
}

export function ServiceCard({
  catalog,
  clientId,
  duration,
  entityName,
  service,
  today,
}: {
  catalog: CatalogServiceOption[];
  clientId: string;
  duration: string;
  entityName?: string | null;
  service: ClientServiceValues & {
    nextAdjustmentDate: string | null;
    paidCharges: number;
    paidRevenue: number;
    pendingCharges: number;
    promotionalCyclesUsed: number;
    status: string;
  };
  /** Hoje no fuso do workspace, para marcar o vencimento que já passou. */
  today: string;
}) {
  const [editing, setEditing] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const badge = stateBadges[service.status] ?? stateBadges.ended;

  if (editing) {
    return (
      <article className="service-card service-card--editing" id={`service-${service.id}`}>
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-brand-soft text-brand-strong">
            <Icon name="edit" />
          </span>
          <div>
            <h3>Editar {service.name}</h3>
            <p>Cobranças já pagas não mudam. As pendentes acompanham o novo valor.</p>
          </div>
        </div>
        <ServiceApplicationForm
          catalog={catalog}
          clientId={clientId}
          onCancel={() => setEditing(false)}
          service={service}
        />
      </article>
    );
  }

  // Recorrente ativo sem nada pendente parou de faturar (cancelamento sem próximo ciclo,
  // exclusão da cobrança ou dados antigos): o cartão avisa e oferece repor o ciclo.
  const missingCycle =
    service.status === "active" && service.billingType !== "single" && service.pendingCharges === 0;
  // Venda única ativa sem pendente nem paga (parcelas excluídas, por exemplo) não aparecia em
  // Cobranças nem em Alertas: não havia onde receber. O cartão avisa e recria as parcelas.
  const missingInstallments =
    service.status === "active" &&
    service.billingType === "single" &&
    service.pendingCharges === 0 &&
    service.paidCharges === 0;
  // Data passada com cobrança aberta é atraso, não data desatualizada: a agenda só avança
  // quando o ciclo é pago. Sem o aviso, "13/09" no cartão parecia erro do sistema.
  const overdue =
    service.status === "active" &&
    service.pendingCharges > 0 &&
    Boolean(service.nextDueDate) &&
    (service.nextDueDate ?? "") < today;
  const longNotes = (service.notes?.length ?? 0) > 180;
  const pricing = currentServiceOwnRevenue(service);
  const promoLabel = promotionalStatusLabel({
    promoActive: pricing.promoActive,
    promoRemaining: pricing.promoRemaining,
    promoTotalCycles: pricing.promoTotalCycles,
    promotionalCyclesUsed: service.promotionalCyclesUsed,
  });
  // Adicional de repasse acompanha a verba de mídia; só o declarado como receita
  // entra no que você recebe (ADR-0018).
  const additionalRevenue = service.additionalFeeIsRevenue ? Number(service.additionalFee) : 0;
  const passThrough =
    Number(service.mediaBudget) +
    (service.additionalFeeIsRevenue ? 0 : Number(service.additionalFee));
  // Ciclo atual de R$ 0 (cortesia ou mês gratuito) não é dívida: só fica "a confirmar".
  const courtesyCycle = pricing.amount + additionalRevenue + passThrough === 0;

  return (
    <article className="service-card" id={`service-${service.id}`}>
      <div className="service-card__body">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="service-card__title">{service.name}</h3>
            {entityName ? (
              <span className="entity-chip mt-1">
                <Icon className="size-3.5" name="building" /> {entityName}
              </span>
            ) : null}
          </div>
          <span className={badge.className}>
            <Icon className="size-3.5" name={badge.icon} /> {badge.label}
          </span>
        </div>
        {service.description ? (
          <p className="text-muted mt-2 text-sm">{service.description}</p>
        ) : null}
        <dl className="service-card__facts">
          <div>
            <dt>Valor cheio</dt>
            <dd>
              <Money value={service.listPrice} />
            </dd>
          </div>
          <div>
            <dt>{additionalRevenue > 0 ? "A receber" : "Valor atual"}</dt>
            <dd className="text-positive font-black">
              <Money value={pricing.amount + additionalRevenue} />
            </dd>
            {additionalRevenue > 0 ? (
              <dd className="service-card__note">
                <Money value={pricing.amount} /> + <Money value={additionalRevenue} /> de adicional
              </dd>
            ) : pricing.promoActive ? (
              <dd className="service-card__note">{promoLabel}</dd>
            ) : service.discountType !== "none" ? (
              <dd className="service-card__note">
                desconto de{" "}
                {service.discountType === "percentage" ? (
                  formatPercent(service.discountValue)
                ) : (
                  <Money value={service.discountValue} />
                )}
              </dd>
            ) : null}
          </div>
          <div>
            <dt>Cobrança</dt>
            <dd>{billingFrequencyLabel(service.billingType)}</dd>
            {service.billingType === "single" && service.installmentCount > 1 ? (
              <dd className="service-card__note">{service.installmentCount} parcelas</dd>
            ) : null}
          </div>
          <div>
            <dt>Próximo vencimento</dt>
            <dd>
              {service.status === "paused"
                ? "Pausado"
                : service.nextDueDate
                  ? formatDatePtBr(service.nextDueDate)
                  : "Sem próxima data"}
            </dd>
            {overdue && !courtesyCycle ? (
              <dd className="service-card__note text-negative font-bold">em atraso, não pago</dd>
            ) : null}
          </div>
          <div>
            <dt>Tempo contratado</dt>
            <dd>{duration}</dd>
          </div>
          <div>
            <dt>Repasses</dt>
            <dd>
              <Money value={passThrough} />
            </dd>
            {passThrough > 0 ? (
              <dd className="service-card__note">
                {service.additionalFeeIsRevenue
                  ? "verba de mídia"
                  : "mídia + adicional de terceiro"}
              </dd>
            ) : null}
          </div>
        </dl>
        {service.notes ? (
          <div className="service-note mt-3">
            <p className={`whitespace-pre-line ${longNotes && !notesOpen ? "line-clamp-3" : ""}`}>
              <strong>Observação:</strong> {service.notes}
            </p>
            {longNotes ? (
              <button
                aria-expanded={notesOpen}
                className="text-brand-strong mt-1 text-xs font-bold"
                onClick={() => setNotesOpen((current) => !current)}
                type="button"
              >
                {notesOpen ? "Mostrar menos" : "Ler observação inteira"}
              </button>
            ) : null}
          </div>
        ) : null}
        {/* Com adicional, a nota do valor explica a soma: a promoção ganha a própria faixa. */}
        {pricing.promoActive && additionalRevenue > 0 ? (
          <p className="service-note service-note--promo mt-3">{promoLabel}</p>
        ) : null}
        {/* Promoção já usada vira histórico discreto. Se o valor normal também é R$ 0, ela não
            muda nada e só confundia ao lado do desconto integral. */}
        {service.promotionalPrice !== null && !pricing.promoActive && pricing.amount > 0 ? (
          <p className="service-note mt-2">
            Promoção encerrada:{" "}
            {service.promotionalPrice === 0 ? (
              countLabel(service.promotionalCycles ?? 0, "ciclo gratuito", "ciclos gratuitos")
            ) : (
              <>
                {countLabel(service.promotionalCycles ?? 0, "ciclo", "ciclos")} por{" "}
                <Money value={service.promotionalPrice} />
              </>
            )}
          </p>
        ) : null}
        {missingCycle ? (
          <div className="service-note service-note--warning mt-3" role="note">
            <p>
              <Icon className="size-4" name="alert" /> Serviço ativo sem cobrança pendente: nada
              será cobrado até você gerar a próxima.
            </p>
            <form action={restoreServiceCycle} className="mt-2">
              <input name="clientId" type="hidden" value={clientId} />
              <input name="id" type="hidden" value={service.id} />
              <button className="service-action" type="submit">
                <Icon className="size-4" name="plus" /> Gerar próxima cobrança
              </button>
            </form>
          </div>
        ) : null}
        {missingInstallments ? (
          <div className="service-note service-note--warning mt-3" role="note">
            <p>
              <Icon className="size-4" name="alert" /> Serviço ativo sem nenhuma cobrança: ele não
              aparece em Cobranças nem em Alertas, e não há onde registrar o pagamento.
            </p>
            <form action={restoreSingleServiceCharges} className="mt-2">
              <input name="clientId" type="hidden" value={clientId} />
              <input name="id" type="hidden" value={service.id} />
              <button className="service-action" type="submit">
                <Icon className="size-4" name="plus" />{" "}
                {service.installmentCount > 1
                  ? `Gerar as ${service.installmentCount} parcelas`
                  : "Gerar a cobrança"}
              </button>
            </form>
          </div>
        ) : null}
        {service.nextAdjustmentDate ? (
          <AdjustmentNote
            clientId={clientId}
            currentPrice={discountedPrice(service)}
            service={{ ...service, nextAdjustmentDate: service.nextAdjustmentDate }}
            today={today}
          />
        ) : null}
      </div>

      <div className="service-actions">
        {service.status !== "ended" ? (
          <button className="service-action" onClick={() => setEditing(true)} type="button">
            <Icon className="size-4" name="edit" /> Editar
          </button>
        ) : null}
        {service.status === "active" ? (
          <StateForm
            clientId={clientId}
            icon="pause"
            label="Pausar"
            serviceId={service.id}
            state="paused"
          />
        ) : null}
        {service.status !== "active" ? (
          <StateForm
            clientId={clientId}
            icon="play"
            label={service.status === "paused" ? "Retomar" : "Reativar"}
            serviceId={service.id}
            state="active"
          />
        ) : null}
        {service.status !== "ended" ? (
          <form action={setClientServiceState}>
            <input name="clientId" type="hidden" value={clientId} />
            <input name="id" type="hidden" value={service.id} />
            <input name="state" type="hidden" value="ended" />
            <ConfirmDialog
              className="service-action"
              confirmLabel="Encerrar serviço"
              confirmation="O serviço para de gerar cobranças de vez e sai do radar de alertas. O histórico e as cobranças já criadas continuam intactos. Se for uma parada temporária, use Pausar."
              icon="archive"
              label="Encerrar"
              title={`Encerrar ${service.name}`}
              tone="default"
              triggerIcon="archive"
            />
          </form>
        ) : null}
        <form action={deleteClientService}>
          <input name="clientId" type="hidden" value={clientId} />
          <input name="id" type="hidden" value={service.id} />
          {/* Sem cobrança paga a exclusão é banal; com histórico, o formulário passa a
              enviar `force` e o botão fica travado alguns segundos antes de liberar. */}
          {service.paidCharges > 0 ? (
            <>
              <input name="force" type="hidden" value="on" />
              <ConfirmDialog
                className="service-action service-action--danger"
                confirmLabel="Excluir mesmo assim"
                confirmation="Isso apaga o serviço e todo o histórico dele, inclusive o que já foi pago. Não há como desfazer."
                holdSeconds={3}
                icon="trash"
                label="Excluir"
                title={`Excluir ${service.name}`}
                triggerIcon="trash"
              >
                <div className="destructive-impact">
                  <p>
                    <strong>
                      {countLabel(service.paidCharges, "cobrança já paga", "cobranças já pagas")}
                    </strong>
                    , somando{" "}
                    <strong>
                      <Money value={service.paidRevenue} />
                    </strong>{" "}
                    de receita. Tudo sai do histórico
                    {service.pendingCharges > 0
                      ? `, junto com ${countLabel(service.pendingCharges, "pendente", "pendentes")}`
                      : ""}
                    .
                  </p>
                  <p className="destructive-impact__hint">
                    Para só parar de cobrar sem apagar nada, use <strong>Encerrar</strong>.
                  </p>
                </div>
              </ConfirmDialog>
            </>
          ) : (
            <ConfirmDialog
              className="service-action service-action--danger"
              confirmLabel="Excluir serviço"
              confirmation="O serviço e suas cobranças ainda não pagas são removidos. Este serviço não tem pagamento confirmado, então nada sai do histórico financeiro."
              icon="trash"
              label="Excluir"
              title={`Excluir ${service.name}`}
              triggerIcon="trash"
            />
          )}
        </form>
      </div>
    </article>
  );
}

/**
 * Lembrete de reajuste no cartão: quando revisar, a referência escolhida e, perto da data, o
 * botão para registrar que o reajuste foi feito (avança o recorrente, encerra o único).
 */
function AdjustmentNote({
  clientId,
  currentPrice,
  service,
  today,
}: {
  clientId: string;
  currentPrice: number;
  service: {
    adjustmentIntervalMonths: number | null;
    adjustmentRate: number | null;
    adjustmentRepeats?: boolean;
    adjustmentTargetPrice?: number | null;
    id: string;
    nextAdjustmentDate: string;
  };
  today: string;
}) {
  const once = service.adjustmentRepeats === false;
  const target = service.adjustmentTargetPrice ?? null;
  const targetRate =
    target !== null && currentPrice > 0 ? ((target - currentPrice) / currentPrice) * 100 : null;
  // Mesma janela do radar de alertas: o botão aparece quando a revisão já está à vista.
  const due = service.nextAdjustmentDate <= addDays(today, 30);

  return (
    <div className="service-note mt-2">
      <p>
        {once ? "Revisar preço uma vez em " : "Revisar preço em "}
        {formatDatePtBr(service.nextAdjustmentDate)}
        {!once && service.adjustmentIntervalMonths
          ? ` · a cada ${service.adjustmentIntervalMonths} ${service.adjustmentIntervalMonths === 1 ? "mês" : "meses"}`
          : ""}
        {target !== null ? (
          <>
            {" · novo valor "}
            <Money value={target} />
            {targetRate !== null
              ? ` (${targetRate < 0 ? "−" : "+"}${formatPercent(Math.abs(Math.round(targetRate * 100) / 100))})`
              : ""}
          </>
        ) : service.adjustmentRate !== null ? (
          ` · sugestão de ${formatPercent(service.adjustmentRate)}`
        ) : (
          ""
        )}
      </p>
      {due ? (
        <form action={completeServiceAdjustment} className="mt-2">
          <input name="clientId" type="hidden" value={clientId} />
          <input name="id" type="hidden" value={service.id} />
          <input name="dueOn" type="hidden" value={service.nextAdjustmentDate} />
          <button className="service-action" type="submit">
            <Icon className="size-4" name="check" />{" "}
            {once ? "Reajuste feito, encerrar lembrete" : "Reajuste feito, lembrar no próximo"}
          </button>
        </form>
      ) : null}
    </div>
  );
}
