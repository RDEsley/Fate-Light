"use client";

import { useActionState, useState } from "react";

import { createCharge } from "@/app/_actions/mvp";
import { CheckboxField, FormActions, TextField, ToggleCard } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { EntitySelect, type ClientEntityOption } from "@/components/ui/form-controls";
import { FormMore } from "@/components/ui/form-panel";
import { Icon } from "@/components/ui/icon";
import { MoneyField } from "@/components/ui/money-field";
import { SelectField } from "@/components/ui/select-field";
import { IntegerField } from "@/components/ui/integer-field";
import { PercentField } from "@/components/ui/percent-field";
import { additionalNatureOptions } from "@/features/mvp/additional-fee";
import {
  commissionDaysProblem,
  computeExcessCommission,
  percentToHundredths,
  type CommissionTerms,
} from "@/features/mvp/commission";
import { formatCurrency, formatPercent } from "@/features/mvp/format";
import { centsToCanonical, persistedToCents } from "@/features/mvp/money";
import { paymentMethodOptions } from "@/features/mvp/payment-methods";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { SubmitButton } from "../../_components/submit-button";
import { ChargeDueDateField } from "../../cobrancas/charge-due-date-field";

/** A cobrança precisa cobrar alguma coisa; o servidor repete a mesma regra. */
function validateCharge(formData: FormData): Record<string, string> {
  const total = ["companyRevenue", "mediaBudget", "additionalFee"].reduce(
    (sum, field) => sum + Number(formData.get(field) || 0),
    0,
  );
  return total > 0
    ? {}
    : { companyRevenue: "Informe algum valor: receita, verba de mídia ou adicional." };
}

/**
 * Cobrança manual no contexto do cliente. Nunca grava `client_service_id`:
 * vínculo com serviço só orienta a UX; a agenda automática do serviço não avança.
 */
export function ChargeForm({
  clientId,
  defaultEntityId,
  defaultServiceId,
  entities = [],
  returnTo,
  savedCommission = null,
  services,
}: {
  clientId: string;
  defaultEntityId?: string;
  defaultServiceId?: string;
  entities?: ClientEntityOption[];
  returnTo?: string;
  /** Limite e percentual lembrados no cliente na última comissão calculada. */
  savedCommission?: CommissionTerms | null;
  services: { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState(createCharge, initialActionState);
  const sent = submittedValues(state);
  const destination = returnTo ?? `/clientes/${clientId}`;
  const contextService = services.find((service) => service.id === defaultServiceId);
  const defaultDescription = contextService ? `Ajuste — ${contextService.name}` : "";
  const [alreadyPaid, setAlreadyPaid] = useState(sent.checkbox("alreadyPaid"));
  const [undated, setUndated] = useState(sent.checkbox("noDueDate"));
  const [additionalCents, setAdditionalCents] = useState<number | null>(
    persistedToCents(sent.text("additionalFee")),
  );
  // Os campos da calculadora vão junto no envio (o servidor os ignora): após uma recusa
  // voltam preenchidos e o resultado mostrado continua batendo com o que está na tela.
  const [commission, setCommission] = useState(sent.checkbox("commissionCalculator"));
  const [baseCents, setBaseCents] = useState<number | null>(
    persistedToCents(sent.text("commissionBase")),
  );
  // Depois de uma recusa vale o que foi enviado; antes, os termos lembrados no cliente.
  const thresholdDefault = sent.text(
    "commissionThreshold",
    savedCommission && savedCommission.threshold > 0 ? String(savedCommission.threshold) : "",
  );
  const rateDefault = sent.text(
    "commissionRate",
    savedCommission ? String(savedCommission.rate) : "",
  );
  const [thresholdCents, setThresholdCents] = useState<number | null>(
    persistedToCents(thresholdDefault),
  );
  const [rate, setRate] = useState(rateDefault);
  const [coveredDays, setCoveredDays] = useState(sent.text("commissionCoveredDays"));
  const [monthDays, setMonthDays] = useState(sent.text("commissionMonthDays"));
  const [revenueCents, setRevenueCents] = useState<number | null>(
    persistedToCents(sent.text("companyRevenue")),
  );
  // "Usar" remonta descrição e receita com o cálculo. Vale só enquanto não houver envio
  // mais novo: depois de uma recusa, o que a pessoa enviou volta a ter prioridade.
  const [filled, setFilled] = useState<{
    cents: number;
    description: string;
    key: number;
    state: typeof state;
  } | null>(null);
  const currentFill = filled !== null && filled.state === state ? filled : null;
  const rateHundredths = percentToHundredths(rate);
  const coveredDaysValue = Number(coveredDays) || null;
  const monthDaysValue = Number(monthDays) || null;
  const daysProblem =
    thresholdCents !== null && thresholdCents > 0
      ? commissionDaysProblem(coveredDaysValue, monthDaysValue)
      : null;
  // O limite é opcional: em branco, a comissão vale sobre o valor inteiro. Os dias só
  // contam quando há limite, porque é ele que fica proporcional.
  const hasThreshold = thresholdCents !== null && thresholdCents > 0;
  const commissionResult =
    baseCents !== null && rateHundredths > 0
      ? computeExcessCommission({
          baseCents,
          coveredDays: hasThreshold ? coveredDaysValue : null,
          monthDays: hasThreshold ? monthDaysValue : null,
          rateHundredths,
          thresholdCents: hasThreshold ? thresholdCents : 0,
        })
      : null;
  const useCommission = () => {
    if (!commissionResult || commissionResult.commissionCents === 0) return;
    setFilled((current) => ({
      cents: commissionResult.commissionCents,
      description: hasThreshold
        ? `Comissão ${formatPercent(rateHundredths / 100)} sobre o excedente de ${formatCurrency(
            commissionResult.thresholdCents / 100,
          )}`
        : `Comissão de ${formatPercent(rateHundredths / 100)} sobre ${formatCurrency(
            (baseCents ?? 0) / 100,
          )}`,
      key: (current?.key ?? 0) + 1,
      state,
    }));
    setRevenueCents(commissionResult.commissionCents);
  };
  // Receita diferente da comissão calculada: aviso visível, nunca correção silenciosa.
  const revenueMismatch =
    commission &&
    commissionResult !== null &&
    commissionResult.commissionCents > 0 &&
    filled !== null &&
    revenueCents !== commissionResult.commissionCents;
  const hasEntities = entities.some((entity) => entity.clientId === clientId);
  const hasAdditional = additionalCents !== null && additionalCents > 0;

  return (
    <Form action={formAction} className="grid gap-4" state={state} validate={validateCharge}>
      <input name="clientId" type="hidden" value={clientId} />
      <input name="returnTo" type="hidden" value={destination} />

      {contextService ? (
        <p className="helper-note" role="note">
          <Icon className="size-4" name="info" />
          <span>
            Contexto: serviço <strong>{contextService.name}</strong>. Esta cobrança é avulsa e{" "}
            <strong>não altera a agenda automática</strong> do serviço.
          </span>
        </p>
      ) : null}

      <div className="form-grid sm:grid-cols-2 lg:grid-cols-12">
        <TextField
          className={hasEntities ? "sm:col-span-2 lg:col-span-8" : "sm:col-span-2 lg:col-span-6"}
          defaultValue={
            currentFill ? currentFill.description : sent.text("description", defaultDescription)
          }
          key={`description-${filled?.key ?? 0}`}
          label="Descrição"
          maxLength={200}
          minLength={2}
          name="description"
          placeholder="Ex.: Ajuste pontual — agosto"
          required
        />
        <EntitySelect
          className="sm:col-span-2 lg:col-span-4"
          clientId={clientId}
          defaultValue={sent.text("clientEntityId", defaultEntityId ?? "")}
          entities={entities}
        />
        <MoneyField
          className={hasEntities ? "lg:col-span-6" : "lg:col-span-3"}
          defaultValue={
            currentFill ? centsToCanonical(currentFill.cents) : sent.text("companyRevenue")
          }
          key={`revenue-${filled?.key ?? 0}`}
          hint="O que fica com você. É este valor que entra nos relatórios de faturamento."
          label="Receita própria"
          name="companyRevenue"
          onCentsChange={setRevenueCents}
        />
        <ChargeDueDateField
          className={hasEntities ? "lg:col-span-6" : "lg:col-span-3"}
          defaultUndated={undated}
          defaultValue={sent.text("dueDate")}
          onUndatedChange={setUndated}
        />
      </div>

      <ToggleCard
        checked={commission}
        description="Informe o valor de referência e o percentual: o sistema calcula a comissão. Serve para qualquer valor."
        name="commissionCalculator"
        onCheckedChange={setCommission}
        title="Calcular comissão por percentual"
      >
        {commission ? (
          <div className="grid gap-3">
            <div className="form-grid sm:grid-cols-2 lg:grid-cols-3">
              <MoneyField
                defaultValue={sent.text("commissionBase")}
                hint="O valor sobre o qual a comissão é calculada, como as vendas ou a verba do mês."
                label="Valor de referência"
                name="commissionBase"
                onCentsChange={setBaseCents}
              />
              <PercentField
                defaultValue={rateDefault}
                label="Percentual"
                name="commissionRate"
                onCanonicalChange={setRate}
              />
              <MoneyField
                defaultValue={thresholdDefault}
                hint="Só se o contrato paga comissão apenas sobre o que passar de um valor. Em branco, vale o valor inteiro."
                label="Descontar um limite"
                name="commissionThreshold"
                onCentsChange={setThresholdCents}
                optional
              />
              {hasThreshold ? (
                <>
                  <IntegerField
                    defaultValue={sent.text("commissionCoveredDays")}
                    hint="Só no primeiro período, quando ele não cobre o mês inteiro. O limite fica proporcional."
                    label="Dias cobertos"
                    max={31}
                    min={1}
                    name="commissionCoveredDays"
                    onValueChange={setCoveredDays}
                    optional
                  />
                  <IntegerField
                    defaultValue={sent.text("commissionMonthDays")}
                    label="Dias do mês"
                    max={31}
                    min={28}
                    name="commissionMonthDays"
                    onValueChange={setMonthDays}
                    optional
                  />
                </>
              ) : null}
            </div>
            <CheckboxField
              defaultChecked={state.status === "idle" || sent.checkbox("commissionRemember")}
              name="commissionRemember"
            >
              Lembrar percentual e limite para este cliente
              <span className="text-muted block text-xs">
                {savedCommission
                  ? "Percentual e limite vieram do cadastro do cliente. Mudou o contrato? Altere aqui e salve."
                  : "No próximo mês a calculadora já abre com eles preenchidos."}
              </span>
            </CheckboxField>
            {daysProblem ? (
              <p className="helper-note" role="alert">
                <Icon className="size-4" name="info" />
                <span>
                  {daysProblem === "missing-month-days"
                    ? "Informe também os dias do mês para calcular o limite proporcional."
                    : daysProblem === "month-days"
                      ? "Dias do mês deve ficar entre 28 e 31."
                      : "Dias cobertos deve ficar entre 1 e os dias do mês."}
                </span>
              </p>
            ) : null}
            {revenueMismatch ? (
              <p className="helper-note" role="alert">
                <Icon className="size-4" name="info" />
                <span>
                  A receita própria está em{" "}
                  <strong>{formatCurrency((revenueCents ?? 0) / 100)}</strong>, diferente da
                  comissão calculada agora. Clique em &quot;Usar&quot; de novo se o cálculo mudou.
                </span>
              </p>
            ) : null}
            {commissionResult ? (
              <div aria-live="polite" className="price-summary">
                <div className="min-w-0">
                  <span className="price-summary__label">
                    <Icon className="size-4" name="receipt" />
                    {commissionResult.commissionCents > 0 ? "Comissão" : "Sem comissão"}
                  </span>
                  <span className="price-summary__note">
                    {!hasThreshold
                      ? `${formatPercent(rateHundredths / 100)} de ${formatCurrency((baseCents ?? 0) / 100)}`
                      : commissionResult.commissionCents > 0
                        ? `${formatCurrency(commissionResult.excessCents / 100)} acima do limite de ${formatCurrency(commissionResult.thresholdCents / 100)}`
                        : `O valor não passou de ${formatCurrency(commissionResult.thresholdCents / 100)}: não há comissão a cobrar.`}
                  </span>
                </div>
                {commissionResult.commissionCents > 0 ? (
                  <button
                    className="button button--secondary"
                    onClick={useCommission}
                    type="button"
                  >
                    Usar {formatCurrency(commissionResult.commissionCents / 100)}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </ToggleCard>

      {/* Já paga usa o vencimento como data do pagamento: sem data, a opção não se aplica. */}
      {undated ? null : (
        <ToggleCard
          checked={alreadyPaid}
          description="Para registrar algo que já aconteceu. Entra quitada, na data de vencimento informada."
          name="alreadyPaid"
          onCheckedChange={setAlreadyPaid}
          title="Esta cobrança já foi paga"
        >
          {alreadyPaid ? (
            <SelectField
              defaultValue={sent.text("paymentMethod", "Pix")}
              label="Forma de pagamento"
              name="paymentMethod"
              options={paymentMethodOptions}
            />
          ) : null}
        </ToggleCard>
      )}
      {alreadyPaid && !undated ? null : <input name="paymentMethod" type="hidden" value="Pix" />}

      <FormMore description="Verba de mídia, adicional e observações" title="Opções avançadas">
        <div className={`form-grid sm:grid-cols-2 ${hasAdditional ? "lg:grid-cols-3" : ""}`}>
          <MoneyField
            defaultValue={sent.text("mediaBudget")}
            hint="Dinheiro do cliente que só passa por você para virar anúncio. Não conta como sua receita."
            label="Verba de mídia"
            name="mediaBudget"
            optional
          />
          <MoneyField
            defaultValue={sent.text("additionalFee")}
            hint="Valor extra desta cobrança. Ao preencher, você escolhe se ele é seu ou repasse a terceiro — só o seu entra na receita."
            label="Adicional"
            name="additionalFee"
            onCentsChange={setAdditionalCents}
            optional
          />
          {hasAdditional ? (
            <SelectField
              className="sm:col-span-2 lg:col-span-1"
              defaultValue={sent.text("additionalFeeNature", "revenue")}
              label="O adicional é"
              name="additionalFeeNature"
              options={additionalNatureOptions}
            />
          ) : (
            <input name="additionalFeeNature" type="hidden" value="revenue" />
          )}
        </div>
        <TextField
          defaultValue={sent.text("notes")}
          label="Observações"
          maxLength={5000}
          multiline
          name="notes"
          optional
          rows={3}
        />
      </FormMore>

      <FormActions>
        <SubmitButton idleLabel="Criar cobrança avulsa" />
      </FormActions>
    </Form>
  );
}
