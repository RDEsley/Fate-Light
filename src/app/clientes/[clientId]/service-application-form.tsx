"use client";

import { useActionState, useState, useSyncExternalStore } from "react";

import { applyServiceToClient, editClientService } from "@/app/_actions/client-services";
import { FormActions, FormSection, TextField, ToggleCard } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { DateField, EntitySelect, type ClientEntityOption } from "@/components/ui/form-controls";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { FormMore } from "@/components/ui/form-panel";
import { Icon } from "@/components/ui/icon";
import { IntegerField } from "@/components/ui/integer-field";
import { MoneyField } from "@/components/ui/money-field";
import { PercentField } from "@/components/ui/percent-field";
import { SelectField } from "@/components/ui/select-field";
import { persistedToCents } from "@/features/mvp/money";
import { useWorkspaceTimeZone, workspaceToday } from "@/components/ui/workspace-time-zone";
import { formatCurrency, formatDatePtBr, formatPercent } from "@/features/mvp/format";
import {
  addBillingPeriod,
  billingFrequencies,
  type BillingFrequency,
} from "@/features/mvp/recurrence";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { SubmitButton } from "../../_components/submit-button";

export type CatalogServiceOption = {
  adjustmentIntervalMonths: number | null;
  adjustmentRate: number | null;
  billingType: BillingFrequency;
  defaultPrice: number;
  description: string | null;
  id: string;
  name: string;
};

export type ClientServiceValues = {
  additionalFee: number;
  additionalFeeIsRevenue: boolean;
  adjustmentIntervalMonths: number | null;
  adjustmentRate: number | null;
  /** `false`: lembrete único, daqui a N meses. Ausente vale como recorrente. */
  adjustmentRepeats?: boolean;
  /** Novo valor mensal pretendido no reajuste; só referência. */
  adjustmentTargetPrice?: number | null;
  /** Data já agendada da revisão; mantida enquanto o intervalo não muda. */
  nextAdjustmentDate?: string | null;
  billingType: BillingFrequency;
  /** Item do catálogo de que o serviço partiu; `null` quando é personalizado. */
  catalogServiceId?: string | null;
  description: string | null;
  discountType: "fixed" | "none" | "percentage";
  discountValue: number;
  /** Já existe cobrança paga: a quantidade de parcelas fica travada. */
  hasPayments?: boolean;
  id: string;
  installmentCount: number;
  listPrice: number;
  mediaBudget: number;
  name: string;
  nextDueDate: string | null;
  notes: string | null;
  promotionalCycles: number | null;
  /** Ciclos promocionais já cobrados; os restantes começam no próximo vencimento. */
  promotionalCyclesUsed?: number;
  promotionalPrice: number | null;
  startDate: string;
};

const billingOptions = billingFrequencies.map(([value, label]) => ({
  label,
  value,
}));

const discountOptions = [
  { description: "Cobra o valor cheio", label: "Sem desconto", value: "none" },
  {
    description: "Abate uma porcentagem do valor cheio",
    label: "Percentual",
    value: "percentage",
  },
  {
    description: "Abate um valor em reais",
    label: "Valor fixo",
    value: "fixed",
  },
];

const additionalNatureOptions = [
  {
    description: "Soma na sua receita e no resultado",
    label: "É minha receita",
    value: "revenue",
  },
  {
    description: "Passa por você mas é de terceiro; fica fora da receita",
    label: "É repasse",
    value: "passthrough",
  },
];

function centsToNumber(cents: number | null): number {
  if (cents === null) return 0;
  return cents / 100;
}

/**
 * Regras entre campos que o servidor também confere. Repetidas aqui para a recusa
 * aparecer no campo certo antes de qualquer ida ao servidor.
 */
function validateService(formData: FormData) {
  const errors: Record<string, string> = {};
  const startDate = String(formData.get("startDate") ?? "");
  const nextDueDate = String(formData.get("nextDueDate") ?? "");
  if (startDate && nextDueDate && nextDueDate < startDate) {
    errors.nextDueDate = "O vencimento não pode ser anterior ao início do serviço.";
  }
  const listPrice = Number(formData.get("listPrice") || 0);
  const discountValue = Number(formData.get("discountValue") || 0);
  if (formData.get("discountType") === "fixed" && discountValue > listPrice) {
    errors.discountValue = "O desconto não pode ser maior que o valor cheio.";
  }
  if (formData.get("chargeEntry") === "on") {
    if (!(Number(formData.get("entryAmount")) > 0)) {
      errors.entryAmount = "Informe o valor da entrada.";
    }
    const entryDueDate = String(formData.get("entryDueDate") ?? "");
    // Vencer no dia do primeiro ciclo ou depois cobraria o mesmo período duas vezes.
    if (entryDueDate && nextDueDate && entryDueDate >= nextDueDate) {
      errors.entryDueDate = "A entrada precisa vencer antes do primeiro vencimento do serviço.";
    }
  }
  return errors;
}

export function ServiceApplicationForm({
  catalog,
  clientId,
  defaultEntityId,
  entities = [],
  onCancel,
  service,
}: {
  catalog: CatalogServiceOption[];
  clientId: string;
  defaultEntityId?: string;
  entities?: ClientEntityOption[];
  onCancel?: () => void;
  service?: ClientServiceValues;
}) {
  const editing = Boolean(service);
  const [state, formAction] = useActionState(
    editing ? editClientService : applyServiceToClient,
    initialActionState,
  );
  const sent = submittedValues(state);

  const [name, setName] = useState(service?.name ?? "");
  // Escolher um item do catálogo remonta os campos que guardam o próprio valor.
  const [presetKey, setPresetKey] = useState(0);
  const [listPriceDefault, setListPriceDefault] = useState<number | string | null>(
    service?.listPrice ?? null,
  );
  const [listPriceCents, setListPriceCents] = useState<number | null>(
    persistedToCents(service?.listPrice ?? null),
  );
  const [description, setDescription] = useState(service?.description ?? "");
  const [billingType, setBillingType] = useState<BillingFrequency>(
    service?.billingType ?? "monthly",
  );
  const [discountType, setDiscountType] = useState<"fixed" | "none" | "percentage">(
    service?.discountType ?? "none",
  );
  const [discountValue, setDiscountValue] = useState(service?.discountValue ?? 0);
  const [promotion, setPromotion] = useState(service?.promotionalPrice !== null && editing);
  const [promotionalPriceCents, setPromotionalPriceCents] = useState<number | null>(
    persistedToCents(service?.promotionalPrice ?? null),
  );
  const [promotionalCycles, setPromotionalCycles] = useState(
    service?.promotionalCycles ? String(service.promotionalCycles) : "",
  );
  const [mediaBudgetCents, setMediaBudgetCents] = useState<number | null>(
    persistedToCents(service?.mediaBudget ?? null),
  );
  const [additionalFeeCents, setAdditionalFeeCents] = useState<number | null>(
    persistedToCents(service?.additionalFee ?? null),
  );
  const [additionalNature, setAdditionalNature] = useState(
    service && !service.additionalFeeIsRevenue ? "passthrough" : "revenue",
  );
  // Datas só para as prévias de promoção e reajuste; o servidor recalcula ao salvar.
  const [startDate, setStartDate] = useState(service?.startDate ?? "");
  const [nextDueDate, setNextDueDate] = useState(service?.nextDueDate ?? "");
  const today = useClientToday();
  const [adjustment, setAdjustment] = useState(Boolean(service?.adjustmentIntervalMonths));
  const [adjustmentInterval, setAdjustmentInterval] = useState(
    service?.adjustmentIntervalMonths ? String(service.adjustmentIntervalMonths) : "6",
  );
  const [adjustmentRate, setAdjustmentRate] = useState(
    service?.adjustmentRate ? String(service.adjustmentRate) : "",
  );
  const [adjustmentMode, setAdjustmentMode] = useState(
    sent.text("adjustmentMode", service?.adjustmentRepeats === false ? "once" : "repeat"),
  );
  // Referência do reajuste: percentual ou o novo valor mensal que se quer cobrar.
  const [adjustmentBasis, setAdjustmentBasis] = useState(
    sent.text(
      "adjustmentBasis",
      service?.adjustmentTargetPrice != null && service.adjustmentRate === null ? "value" : "rate",
    ),
  );
  const [adjustmentTargetCents, setAdjustmentTargetCents] = useState<number | null>(
    persistedToCents(service?.adjustmentTargetPrice ?? null),
  );

  const [chargeEntry, setChargeEntry] = useState(sent.checkbox("chargeEntry"));
  const [courtesy, setCourtesy] = useState(
    sent.checkbox("courtesy") || (editing && Number(service?.listPrice) === 0),
  );
  // Cortesia é só um atalho para "valor cheio R$ 0": sem ele era preciso inventar um preço e
  // dar 100% de desconto. O campo continua à vista, com o zero preenchido.
  const toggleCourtesy = (next: boolean) => {
    setCourtesy(next);
    const cents = next ? 0 : null;
    setListPriceDefault(next ? 0 : null);
    setListPriceCents(cents);
    if (next) {
      setDiscountType("none");
      setDiscountValue(0);
      setPromotion(false);
    }
    setPresetKey((key) => key + 1);
  };
  const [installments, setInstallments] = useState(String(service?.installmentCount ?? 1));

  const single = billingType === "single";
  const installmentCount = single ? Math.max(1, Number(installments) || 1) : 1;
  const price = centsToNumber(listPriceCents);
  const finalPrice = Math.max(
    0,
    discountType === "percentage"
      ? price * (1 - discountValue / 100)
      : discountType === "fixed"
        ? price - discountValue
        : price,
  );
  const cycles = Number(promotionalCycles) || 0;
  const promoValue = centsToNumber(promotionalPriceCents);
  const promoActive = !single && promotion && promotionalPriceCents !== null && cycles > 0;
  const previewOwnRevenue = promoActive ? promoValue : finalPrice;
  const additionalFee = centsToNumber(additionalFeeCents);
  // Só o adicional declarado como receita entra no que você recebe (ADR-0018).
  const additionalRevenue = additionalNature === "passthrough" ? 0 : additionalFee;
  const mediaBudget = centsToNumber(mediaBudgetCents);
  const hasEntities = !editing && entities.some((entity) => entity.clientId === clientId);
  const linkedId = service?.catalogServiceId ?? null;
  const linkedOutsideCatalog =
    linkedId && !catalog.some((item) => item.id === linkedId) ? linkedId : null;
  const catalogMatch = catalog.find(
    (item) => item.name.toLocaleLowerCase("pt-BR") === name.trim().toLocaleLowerCase("pt-BR"),
  );

  // O que está ligado dentro de "Personalizar" aparece aqui em cima: o bloco fica
  // recolhido, e um ajuste herdado do catálogo não pode passar sem ser visto.
  const adjustments = [
    discountType === "percentage" && discountValue > 0
      ? `Desconto de ${formatPercent(discountValue)}`
      : null,
    discountType === "fixed" && discountValue > 0
      ? `Desconto de ${formatCurrency(discountValue)}`
      : null,
    promoActive
      ? `${promoValue === 0 ? "Grátis" : formatCurrency(promoValue)} nas ${cycles} primeira${cycles === 1 ? "" : "s"}`
      : null,
    installmentCount > 1 ? `${installmentCount} parcelas mensais` : null,
    adjustment
      ? adjustmentMode === "once"
        ? `Reajuste daqui a ${adjustmentInterval || "?"} meses`
        : `Reajuste a cada ${adjustmentInterval || "?"} meses`
      : null,
    mediaBudget > 0 ? `Mídia ${formatCurrency(mediaBudget)}` : null,
    additionalFee > 0 && additionalNature === "passthrough"
      ? `Repasse ${formatCurrency(additionalFee)}`
      : null,
  ].filter((entry): entry is string => Boolean(entry));

  const chooseCatalogService = (id: string) => {
    const chosen = catalog.find((item) => item.id === id);
    if (!chosen) return;
    setName(chosen.name);
    setDescription(chosen.description ?? "");
    setListPriceDefault(chosen.defaultPrice);
    setListPriceCents(persistedToCents(chosen.defaultPrice));
    setBillingType(chosen.billingType);
    setAdjustment(Boolean(chosen.adjustmentIntervalMonths));
    setAdjustmentInterval(String(chosen.adjustmentIntervalMonths ?? 6));
    setAdjustmentRate(chosen.adjustmentRate === null ? "" : String(chosen.adjustmentRate));
    setPresetKey((key) => key + 1);
  };

  const catalogNote =
    editing || name.trim().length < 2
      ? undefined
      : catalogMatch
        ? `Já existe no catálogo. O valor daqui vale só para este cliente.`
        : `Será salvo no catálogo para reutilizar em outros clientes.`;

  return (
    <Form action={formAction} className="grid gap-4" state={state} validate={validateService}>
      <input name="clientId" type="hidden" value={clientId} />
      {service ? <input name="id" type="hidden" value={service.id} /> : null}

      <div className="form-grid sm:grid-cols-2 xl:grid-cols-12">
        {/* A edição não mexe na entidade: `update_client_service` não reassocia o vínculo,
            e trocá-lo aqui deixaria as cobranças já geradas apontando para outro lugar. */}
        {editing ? null : (
          <EntitySelect
            className="sm:col-span-2 xl:col-span-4"
            clientId={clientId}
            defaultValue={defaultEntityId}
            entities={entities}
          />
        )}
        {editing ? (
          // Trocar o vínculo só muda a referência ao catálogo: nome, valor e cobranças
          // continuam como estão, sem recriar o serviço.
          <SelectField
            className="sm:col-span-2 xl:col-span-4"
            defaultValue={service?.catalogServiceId ?? ""}
            hint="Liga este serviço a um item do catálogo, ou o desliga. Nome, valor e cobranças não mudam."
            label="Vínculo com o catálogo"
            name="serviceId"
            optional
            options={[
              { description: "Sem item do catálogo", label: "Serviço personalizado", value: "" },
              ...catalog.map((item) => ({
                description: formatCurrency(item.defaultPrice),
                label: item.name,
                value: item.id,
              })),
              // O catálogo da tela traz só itens ativos. Sem esta opção, um vínculo com item
              // arquivado aparecia como "Serviço personalizado" embora continuasse gravado.
              ...(linkedOutsideCatalog
                ? [
                    {
                      description: "Fora do catálogo ativo",
                      label: "Item arquivado do catálogo",
                      value: linkedOutsideCatalog,
                    },
                  ]
                : []),
            ]}
            placeholder="Serviço personalizado"
          />
        ) : (
          <SelectField
            className={hasEntities ? "xl:col-span-4" : "xl:col-span-5"}
            defaultValue=""
            hint="Escolha um item do catálogo para preencher nome, valor e periodicidade. Você ainda pode ajustar tudo para este cliente."
            label="Partir do catálogo"
            name="serviceId"
            onValueChange={chooseCatalogService}
            optional
            options={[
              {
                description: "Preencho tudo do zero",
                label: "Serviço personalizado",
                value: "",
              },
              ...catalog.map((item) => ({
                description: formatCurrency(item.defaultPrice),
                label: item.name,
                value: item.id,
              })),
            ]}
            placeholder="Serviço personalizado"
          />
        )}
        <TextField
          className={
            editing
              ? "sm:col-span-2 xl:col-span-8"
              : hasEntities
                ? "xl:col-span-4"
                : "xl:col-span-7"
          }
          help={catalogNote}
          label="Nome exibido no cliente"
          maxLength={120}
          minLength={2}
          name="name"
          onValueChange={setName}
          placeholder="Ex.: Gestão de Google Ads"
          required
          value={name}
        />
        <MoneyField
          className={editing ? "sm:col-span-2 xl:col-span-4" : "xl:col-span-3"}
          defaultValue={listPriceDefault}
          hint="O preço sem desconto. É a referência para promoções e reajustes. Use R$ 0,00 para um serviço sem cobrança."
          key={`list-price-${presetKey}`}
          label="Valor cheio"
          name="listPrice"
          onCentsChange={(cents) => {
            setListPriceCents(cents);
            if (cents) setCourtesy(false);
          }}
          required
        />
        <SelectField
          className={editing ? "xl:col-span-4" : "xl:col-span-3"}
          label="Periodicidade"
          name="billingType"
          onValueChange={(value) => setBillingType(value as BillingFrequency)}
          options={billingOptions}
          value={billingType}
        />
        {/* Início e parcelas valem só na criação: a RPC de edição não os altera, então
            mostrá-los editáveis ali prometeria uma mudança que não acontece. */}
        {editing ? (
          <input name="startDate" type="hidden" value={service?.startDate ?? ""} />
        ) : (
          <DateField
            className="xl:col-span-3"
            hint="Quando o trabalho começa. O primeiro vencimento não pode ser anterior a esta data."
            label="Início do serviço"
            name="startDate"
            onValueChange={setStartDate}
            required
          />
        )}
        <DateField
          className={editing ? "xl:col-span-4" : "xl:col-span-3"}
          defaultValue={service?.nextDueDate ?? undefined}
          label={editing ? "Próximo vencimento" : "Primeiro vencimento"}
          name="nextDueDate"
          onValueChange={setNextDueDate}
          required
        />
        {/* Parcelas só existem em cobrança única. Ficam à vista, e não no bloco recolhido,
            porque mudam o valor de cada cobrança. */}
        {single && !service?.hasPayments ? (
          <IntegerField
            className={editing ? "xl:col-span-4" : "xl:col-span-3"}
            defaultValue={installments}
            hint={
              editing
                ? "Pode mudar enquanto nenhuma parcela foi paga: as pendentes são recriadas a partir do próximo vencimento."
                : "Divide o valor em parcelas mensais a partir do primeiro vencimento."
            }
            label="Parcelas"
            max={120}
            min={1}
            name="installmentCount"
            onValueChange={setInstallments}
            required
          />
        ) : (
          <input name="installmentCount" type="hidden" value={service?.installmentCount ?? 1} />
        )}
        {single && service?.hasPayments ? (
          <div className="field xl:col-span-4">
            <div className="field__head">
              <span className="field__label">Parcelas</span>
            </div>
            <input
              aria-label="Parcelas"
              disabled
              value={`${installmentCount} ${installmentCount === 1 ? "parcela" : "parcelas"} · travado após pagamento`}
            />
          </div>
        ) : null}
      </div>

      <ToggleCard
        checked={courtesy}
        description="Valor R$ 0,00, sem desconto nem promoção. Cada ciclo aparece em Cobranças como cortesia e é confirmado com um clique, sem pedir pagamento. Verba de mídia e repasses continuam valendo, se houver."
        name="courtesy"
        onCheckedChange={toggleCourtesy}
        title="Cortesia: serviço sem cobrança"
      />

      {editing ? null : (
        <ToggleCard
          checked={chargeEntry}
          description="Para cobrar na assinatura o período antes do primeiro vencimento. Vira uma cobrança avulsa e não muda a agenda do serviço."
          name="chargeEntry"
          onCheckedChange={setChargeEntry}
          title="Cobrar uma entrada na assinatura"
        >
          {chargeEntry ? (
            <div className="form-grid sm:grid-cols-2">
              <MoneyField
                defaultValue={sent.text("entryAmount")}
                label="Valor da entrada"
                name="entryAmount"
                required
              />
              <DateField
                defaultValue={sent.text("entryDueDate")}
                label="Vencimento da entrada"
                name="entryDueDate"
                required
              />
            </div>
          ) : null}
        </ToggleCard>
      )}

      <div aria-live="polite" className="price-summary">
        <div className="min-w-0">
          <span className="price-summary__label">
            <Icon className="size-4" name="receipt" />
            {additionalRevenue > 0 ? "A receber por cobrança" : "Valor por cobrança"}
          </span>
          <span className="price-summary__note">
            {additionalRevenue > 0
              ? `${formatCurrency(previewOwnRevenue)} do serviço + ${formatCurrency(additionalRevenue)} de adicional`
              : editing
                ? "Cobranças pendentes acompanham o novo valor."
                : "A primeira cobrança é criada automaticamente."}
          </span>
          {adjustments.length ? (
            <span className="price-summary__tags">
              {adjustments.map((entry) => (
                <span key={entry}>{entry}</span>
              ))}
            </span>
          ) : null}
        </div>
        <div className="price-summary__amount">
          <strong className="price-summary__value">
            {installmentCount > 1 ? <small>{installmentCount}x de </small> : null}
            {formatCurrency((previewOwnRevenue + additionalRevenue) / installmentCount)}
          </strong>
          {promoActive ? (
            <span className="price-summary__then">
              depois {formatCurrency(finalPrice + additionalRevenue)}
            </span>
          ) : installmentCount > 1 ? (
            <span className="price-summary__then">
              total {formatCurrency(previewOwnRevenue + additionalRevenue)}
            </span>
          ) : null}
        </div>
      </div>

      {/* Fechado também na edição: aberto, o formulário não cabia na tela. Campo inválido aqui
          dentro reabre o bloco sozinho (Form). */}
      <FormMore
        description="Desconto, promoção, reajuste e repasses"
        title="Personalizar preço e agenda"
      >
        <FormSection title="Desconto">
          <div className="form-grid sm:grid-cols-2">
            <SelectField
              label="Tipo de desconto"
              name="discountType"
              onValueChange={(value) => {
                setDiscountType(value as "fixed" | "none" | "percentage");
                setDiscountValue(0);
              }}
              options={discountOptions}
              value={discountType}
            />
            {discountType === "none" ? (
              <div className="field">
                <div className="field__head">
                  <span className="field__label">Valor do desconto</span>
                </div>
                <input aria-label="Valor do desconto" disabled placeholder="Sem desconto" />
                <input name="discountValue" type="hidden" value="0" />
              </div>
            ) : discountType === "percentage" ? (
              <PercentField
                defaultValue={service?.discountType === "percentage" ? service.discountValue : ""}
                key="discount-percent"
                label="Desconto (%)"
                name="discountValue"
                onCanonicalChange={(value) => setDiscountValue(Number(value) || 0)}
                required
              />
            ) : (
              <MoneyField
                defaultValue={service?.discountType === "fixed" ? service.discountValue : ""}
                key="discount-money"
                label="Desconto (R$)"
                name="discountValue"
                onCentsChange={(cents) => setDiscountValue(centsToNumber(cents))}
                required
              />
            )}
          </div>
        </FormSection>

        <FormSection title="Promoção e reajuste">
          <div className={`form-grid ${single ? "" : "lg:grid-cols-2"}`}>
            {single ? null : (
              <ToggleCard
                checked={promotion}
                description="Outro valor nas primeiras cobranças. Pode ser zero."
                onCheckedChange={setPromotion}
                title="Preço promocional"
              >
                {promotion ? (
                  <div className="grid gap-4">
                    <div className="form-grid sm:grid-cols-2">
                      <MoneyField
                        defaultValue={service?.promotionalPrice ?? ""}
                        label="Valor promocional"
                        name="promotionalPrice"
                        onCentsChange={setPromotionalPriceCents}
                        required
                      />
                      <IntegerField
                        defaultValue={promotionalCycles}
                        label="Quantidade de ciclos"
                        max={60}
                        min={1}
                        name="promotionalCycles"
                        onValueChange={setPromotionalCycles}
                        required
                      />
                    </div>
                    <PromotionSummary
                      billingType={billingType}
                      cycles={cycles}
                      cyclesUsed={service?.promotionalCyclesUsed ?? 0}
                      firstDueDate={nextDueDate}
                      fullPrice={finalPrice}
                      promoCents={promotionalPriceCents}
                    />
                  </div>
                ) : null}
              </ToggleCard>
            )}
            <ToggleCard
              checked={adjustment}
              description="Coloca a revisão do preço no radar de alertas."
              onCheckedChange={setAdjustment}
              title="Lembrete de reajuste"
            >
              {adjustment ? (
                <AdjustmentPlanFields
                  basis={adjustmentBasis}
                  currentPrice={finalPrice}
                  editing={editing}
                  interval={adjustmentInterval}
                  mode={adjustmentMode}
                  onBasisChange={setAdjustmentBasis}
                  onIntervalChange={setAdjustmentInterval}
                  onModeChange={setAdjustmentMode}
                  onRateChange={setAdjustmentRate}
                  onTargetChange={setAdjustmentTargetCents}
                  presetKey={presetKey}
                  rate={adjustmentRate}
                  savedDate={
                    service?.adjustmentIntervalMonths === Number(adjustmentInterval)
                      ? (service.nextAdjustmentDate ?? null)
                      : null
                  }
                  startDate={startDate}
                  targetCents={adjustmentTargetCents}
                  today={today}
                />
              ) : null}
            </ToggleCard>
          </div>
          {single || !promotion ? (
            <>
              <input name="promotionalPrice" type="hidden" value="" />
              <input name="promotionalCycles" type="hidden" value="" />
            </>
          ) : null}
          {adjustment ? null : (
            <>
              <input name="adjustmentIntervalMonths" type="hidden" value="" />
              <input name="adjustmentRate" type="hidden" value="" />
              <input name="adjustmentTargetPrice" type="hidden" value="" />
            </>
          )}
        </FormSection>

        <FormSection title="Repasses">
          <div className={`form-grid sm:grid-cols-2 ${additionalFee > 0 ? "lg:grid-cols-3" : ""}`}>
            <MoneyField
              defaultValue={service ? service.mediaBudget : ""}
              hint="Dinheiro do cliente que só passa por você para ser investido em anúncios. Fica separado da sua receita nos relatórios."
              label="Verba de mídia"
              name="mediaBudget"
              onCentsChange={setMediaBudgetCents}
              optional
            />
            <MoneyField
              defaultValue={service?.additionalFee ?? ""}
              hint="Valor extra cobrado junto do serviço. Ao preencher, você escolhe se ele é seu ou repasse — é isso que define se entra na receita."
              label="Custo adicional"
              name="additionalFee"
              onCentsChange={setAdditionalFeeCents}
              optional
            />
            {additionalFee > 0 ? (
              <SelectField
                className="sm:col-span-2 lg:col-span-1"
                label="O adicional é"
                name="additionalFeeNature"
                onValueChange={setAdditionalNature}
                options={additionalNatureOptions}
                value={additionalNature}
              />
            ) : (
              <input name="additionalFeeNature" type="hidden" value="revenue" />
            )}
          </div>
        </FormSection>

        <FormSection title="Anotações">
          <div className="form-grid sm:grid-cols-2">
            <TextField
              hint="Aparece no cartão do serviço, na ficha do cliente."
              label="Descrição"
              maxLength={3000}
              multiline
              name="description"
              onValueChange={setDescription}
              optional
              value={description}
            />
            <TextField
              defaultValue={sent.text("notes", service?.notes ?? "")}
              hint="Anotação interna, só para você."
              label="Observações"
              maxLength={5000}
              multiline
              name="notes"
              optional
            />
          </div>
        </FormSection>
      </FormMore>

      <FormActions>
        {onCancel ? (
          <button className="button button--secondary" onClick={onCancel} type="button">
            Cancelar
          </button>
        ) : null}
        <SubmitButton idleLabel={editing ? "Salvar alterações" : "Aplicar serviço"} />
      </FormActions>
    </Form>
  );
}

const subscribeToNothing = () => () => {};

/**
 * Hoje no fuso da empresa, o mesmo do servidor ao validar. No servidor fica nulo para a
 * hidratação não depender do instante exato da renderização.
 */
function useClientToday() {
  const timeZone = useWorkspaceTimeZone();
  return useSyncExternalStore(
    subscribeToNothing,
    () => workspaceToday(timeZone),
    () => null,
  );
}

function signed(value: number, text: string) {
  return `${value < 0 ? "−" : "+"}${text}`;
}

function roundedPercent(value: number) {
  return formatPercent(Math.abs(Math.round(value * 100) / 100));
}

/**
 * Prévia de uma mudança de preço: de quanto para quanto, a diferença em reais e em percentual e
 * as datas que importam. Mesmo cartão para promoção e reajuste, para as duas colunas baterem.
 */
function PlanSummary({
  emptyText,
  from,
  schedule,
  suffix,
  to,
}: {
  emptyText: string;
  from: number;
  schedule: string[];
  suffix?: string;
  to: number | null;
}) {
  const difference = to === null ? null : to - from;
  return (
    <div className="plan-summary" aria-live="polite">
      <span className="plan-summary__label">Como fica</span>
      {to !== null && difference !== null ? (
        <>
          <span className="plan-summary__price">
            {formatCurrency(from)}
            <Icon className="size-4" name="chevron-right" />
            <strong>{formatCurrency(to)}</strong>
            {suffix ? <span className="plan-summary__suffix">{suffix}</span> : null}
          </span>
          {from > 0 ? (
            <span className="plan-summary__delta" data-direction={difference < 0 ? "down" : "up"}>
              {signed(difference, formatCurrency(Math.abs(difference)))} (
              {signed(difference, roundedPercent((difference / from) * 100))})
            </span>
          ) : null}
        </>
      ) : (
        <span className="plan-summary__empty">{emptyText}</span>
      )}
      {schedule.length > 0 ? (
        <ul className="plan-summary__schedule">
          {schedule.map((line) => (
            <li key={line}>
              <Icon className="size-4" name="calendar" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Preço promocional: quanto o cliente deixa de pagar e em que datas. Os ciclos que faltam
 * começam no próximo vencimento e seguem a periodicidade do serviço.
 */
function PromotionSummary({
  billingType,
  cycles,
  cyclesUsed,
  firstDueDate,
  fullPrice,
  promoCents,
}: {
  billingType: BillingFrequency;
  cycles: number;
  cyclesUsed: number;
  firstDueDate: string;
  fullPrice: number;
  promoCents: number | null;
}) {
  const promoPrice = promoCents === null ? null : promoCents / 100;
  const remaining = Math.max(0, cycles - cyclesUsed);
  const schedule: string[] = [];

  if (cycles > 0 && remaining === 0) {
    schedule.push(`Os ${cycles} ciclos promocionais já foram cobrados.`);
  } else if (remaining > 0 && firstDueDate) {
    const last = addBillingPeriod(firstDueDate, billingType, remaining - 1);
    const back = addBillingPeriod(firstDueDate, billingType, remaining);
    schedule.push(
      remaining === 1
        ? `Promoção na cobrança de ${formatDatePtBr(firstDueDate)}`
        : `Promoção de ${formatDatePtBr(firstDueDate)} a ${formatDatePtBr(last)} (${remaining} cobranças)`,
      `Volta para ${formatCurrency(fullPrice)} em ${formatDatePtBr(back)}`,
    );
  } else if (remaining > 0) {
    schedule.push(`Vale a partir do ${cyclesUsed > 0 ? "próximo" : "primeiro"} vencimento.`);
  }
  if (remaining > 0 && promoPrice !== null && fullPrice > promoPrice) {
    schedule.push(`Desconto total: ${formatCurrency((fullPrice - promoPrice) * remaining)}`);
  }

  return (
    <PlanSummary
      emptyText={fullPrice > 0 ? "Informe o valor promocional." : "Informe o valor do serviço."}
      from={fullPrice}
      schedule={schedule}
      suffix="por cobrança"
      to={fullPrice > 0 ? promoPrice : null}
    />
  );
}

/** Data da primeira revisão, pela mesma regra do banco ao salvar. */
function adjustmentDate({
  editing,
  months,
  savedDate,
  startDate,
  today,
}: {
  editing: boolean;
  months: number;
  savedDate: string | null;
  startDate: string;
  today: string | null;
}) {
  if (savedDate) return savedDate;
  if (months <= 0) return null;
  // Na criação conta do início do serviço; na edição, de hoje (ver edit_client_service).
  const base = editing ? today : startDate;
  return base ? addBillingPeriod(base, "monthly", months) : null;
}

/**
 * Lembrete de reajuste: quando lembrar (uma vez ou sempre) e a referência, em percentual ou no
 * novo valor mensal. O resultado aparece na hora, com a data do lembrete, e é só informação: o
 * preço do serviço muda apenas quando o usuário edita o valor.
 */
function AdjustmentPlanFields({
  basis,
  currentPrice,
  editing,
  interval,
  mode,
  onBasisChange,
  onIntervalChange,
  onModeChange,
  onRateChange,
  onTargetChange,
  presetKey,
  rate,
  savedDate,
  startDate,
  targetCents,
  today,
}: {
  basis: string;
  currentPrice: number;
  editing: boolean;
  interval: string;
  mode: string;
  onBasisChange: (value: string) => void;
  onIntervalChange: (value: string) => void;
  onModeChange: (value: string) => void;
  onRateChange: (value: string) => void;
  onTargetChange: (value: number | null) => void;
  presetKey: number;
  rate: string;
  savedDate: string | null;
  startDate: string;
  targetCents: number | null;
  today: string | null;
}) {
  const once = mode === "once";
  const months = Number(interval) || 0;
  const target = targetCents === null ? null : targetCents / 100;
  const newPrice =
    basis === "value"
      ? target
      : currentPrice > 0 && rate.trim() !== ""
        ? currentPrice * (1 + (Number(rate) || 0) / 100)
        : null;
  const monthsLabel = `${months} ${months === 1 ? "mês" : "meses"}`;
  const date = adjustmentDate({ editing, months, savedDate, startDate, today });
  const schedule =
    months <= 0
      ? []
      : [
          date
            ? `${savedDate ? "Próximo lembrete" : "Lembrete"} em ${formatDatePtBr(date)}`
            : `Lembrete ${monthsLabel} após o início do serviço`,
          once ? "Uma única vez" : `Depois, a cada ${monthsLabel}`,
        ];

  return (
    <div className="grid gap-4">
      <div className="form-grid sm:grid-cols-2">
        <ChoiceChips
          defaultValue={mode}
          key={`adjustment-mode-${presetKey}`}
          label="Quando lembrar"
          name="adjustmentMode"
          onValueChange={onModeChange}
          options={[
            { label: "Uma vez", value: "once" },
            { label: "Sempre", value: "repeat" },
          ]}
        />
        <IntegerField
          defaultValue={interval}
          key={`adjustment-interval-${presetKey}`}
          label={once ? "Daqui a quantos meses" : "A cada quantos meses"}
          max={60}
          min={1}
          name="adjustmentIntervalMonths"
          onValueChange={onIntervalChange}
          required
        />
      </div>
      {/* A referência e o valor ficam numa coluna; o cartão ocupa a altura das duas linhas,
          alinhado em cima com as opções e embaixo com o campo. */}
      <div className="form-grid plan-row sm:grid-cols-2">
        <div className="grid gap-4">
          <ChoiceChips
            defaultValue={basis}
            key={`adjustment-basis-${presetKey}`}
            label="Referência do reajuste"
            name="adjustmentBasis"
            onValueChange={onBasisChange}
            options={[
              { label: "Porcentagem", value: "rate" },
              { label: "Novo valor", value: "value" },
            ]}
          />
          {basis === "value" ? (
            <>
              <MoneyField
                defaultValue={target}
                key={`adjustment-target-${presetKey}`}
                label="Novo valor mensal"
                name="adjustmentTargetPrice"
                onCentsChange={onTargetChange}
                required
              />
              <input name="adjustmentRate" type="hidden" value="" />
            </>
          ) : (
            <>
              <PercentField
                defaultValue={rate}
                key={`adjustment-rate-${presetKey}`}
                label="Reajuste (%)"
                name="adjustmentRate"
                onCanonicalChange={onRateChange}
                required
              />
              <input name="adjustmentTargetPrice" type="hidden" value="" />
            </>
          )}
        </div>
        <PlanSummary
          emptyText={currentPrice > 0 ? "Informe a referência." : "Informe o valor do serviço."}
          from={currentPrice}
          schedule={schedule}
          to={currentPrice > 0 ? newPrice : null}
        />
      </div>
      <p className="helper-note" role="note">
        <Icon className="size-4" name="info" />
        <span>O cálculo é só referência: o preço do serviço não muda sozinho.</span>
      </p>
    </div>
  );
}
