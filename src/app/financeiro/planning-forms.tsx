"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { FormActions, TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { DateField } from "@/components/ui/form-controls";
import { MoneyField } from "@/components/ui/money-field";
import { formatCurrency } from "@/features/mvp/format";
import { planningProfileOrder, planningProfiles } from "@/features/planning/rules";
import { initialActionState, submittedValues, type ActionState } from "@/lib/forms/action-state";

import {
  checkBalance,
  createGoal,
  releaseThirdParty,
  startPlan,
  updatePlanSettings,
} from "./actions";

export type SpendingDefaults = {
  estimatedCompany: number | null;
  estimatedPersonal: number | null;
  profile: string;
  company: number | null;
  personal: number | null;
  /** Aviso sobre a estimativa: quantos meses ela tem por trás. */
  note: string;
};

const canonical = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2));

type Sent = ReturnType<typeof submittedValues>;

function SpendingFields({ sent, spending }: { sent: Sent; spending: SpendingDefaults }) {
  return (
    <div className="grid gap-3">
      <div className="form-grid sm:grid-cols-2">
        <MoneyField
          defaultValue={sent.text("companySpending", canonical(spending.company))}
          hint="Tudo que a empresa paga em um mês comum, incluindo as contas já cadastradas em Despesas."
          label="Gasto mensal da empresa"
          name="companySpending"
          optional
        />
        <MoneyField
          defaultValue={sent.text("personalSpending", canonical(spending.personal))}
          hint="O que você precisa tirar por mês para viver. Deixe em branco se só cuida do dinheiro da empresa aqui."
          label="Gasto mensal pessoal"
          name="personalSpending"
          optional
        />
      </div>
      <p className="planning-note">{spending.note}</p>
      <input name="estimatedCompany" type="hidden" value={canonical(spending.estimatedCompany)} />
      <input name="estimatedPersonal" type="hidden" value={canonical(spending.estimatedPersonal)} />
    </div>
  );
}

function ProfileField({ sent, value }: { sent: Sent; value: string }) {
  const [profile, setProfile] = useState(sent.text("profile", value));
  const selected = planningProfileOrder.find((key) => key === profile) ?? "balanced";
  return (
    <div className="grid gap-2">
      <ChoiceChips
        defaultValue={selected}
        label="Seu jeito de guardar"
        name="profile"
        onValueChange={setProfile}
        options={planningProfileOrder.map((key) => ({
          label: planningProfiles[key].label,
          value: key,
        }))}
      />
      <p aria-live="polite" className="planning-note">
        {planningProfiles[selected].description} Reserva de{" "}
        {planningProfiles[selected].reserveMonths.steady} meses, ou{" "}
        {planningProfiles[selected].reserveMonths.variable} se a receita variar muito. As contas vêm
        sempre primeiro.
      </p>
    </div>
  );
}

function BalanceFields({
  defaults,
  sent,
}: {
  defaults?: { amount: number; thirdParty: number };
  sent: Sent;
}) {
  return (
    <div className="form-grid sm:grid-cols-2 lg:grid-cols-3">
      <MoneyField
        defaultValue={sent.text("amount", canonical(defaults?.amount ?? null))}
        hint="Some as contas e o que já está guardado ou investido. O sistema não acessa o seu banco."
        label="Quanto você tem hoje"
        name="amount"
        required
      />
      <DateField
        defaultValue={sent.text("checkedOn")}
        label="Data deste saldo"
        name="checkedOn"
        required
      />
      <MoneyField
        defaultValue={sent.text("thirdParty", canonical(defaults?.thirdParty ?? null))}
        hint="Verba de anúncios e repasses que já caíram na conta e ainda não foram usados. Não são seus, então ficam fora das sugestões."
        label="Quanto disso é de clientes"
        name="thirdParty"
        optional
      />
    </div>
  );
}

/** Primeiro uso: saldo, gasto do mês e perfil. O passo seguinte já é a sugestão. */
export function StartForm({ spending }: { spending: SpendingDefaults }) {
  const [state, formAction] = useActionState(startPlan, initialActionState);
  const sent = submittedValues(state);
  return (
    <Form action={formAction} className="planning-start" state={state}>
      <section>
        <h2>1. Quanto você tem?</h2>
        <BalanceFields sent={sent} />
      </section>
      <section>
        <h2>2. Quanto custa o seu mês?</h2>
        <SpendingFields sent={sent} spending={spending} />
      </section>
      <section>
        <h2>3. Como você prefere guardar?</h2>
        <ProfileField sent={sent} value={spending.profile} />
      </section>
      <FormActions>
        <SubmitButton idleLabel="Ver a sugestão" pendingLabel="Calculando…" />
      </FormActions>
    </Form>
  );
}

export function BalanceForm({ defaults }: { defaults: { amount: number; thirdParty: number } }) {
  const [state, formAction] = useActionState(checkBalance, initialActionState);
  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <BalanceFields defaults={defaults} sent={submittedValues(state)} />
      <FormActions>
        <SubmitButton idleLabel="Salvar saldo" />
      </FormActions>
    </Form>
  );
}

export function SettingsForm({ spending }: { spending: SpendingDefaults }) {
  const [state, formAction] = useActionState(updatePlanSettings, initialActionState);
  const sent = submittedValues(state);
  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <SpendingFields sent={sent} spending={spending} />
      <ProfileField sent={sent} value={spending.profile} />
      <FormActions>
        <SubmitButton idleLabel="Salvar ajustes" />
      </FormActions>
    </Form>
  );
}

export function ReleaseForm({ heldCents, requestId }: { heldCents: number; requestId: string }) {
  const [request] = useState(requestId);
  const [state, formAction] = useActionState(releaseThirdParty, initialActionState);
  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <input name="requestId" type="hidden" value={request} />
      <MoneyField
        defaultValue={submittedValues(state).text("amount", canonical(heldCents))}
        help={`Há ${formatCurrency(heldCents / 100)} de clientes na conta.`}
        hint="Use quando a verba foi gasta em anúncios ou o repasse foi entregue. Sai do saldo, sem virar despesa."
        label="Valor já usado ou repassado"
        name="amount"
        required
      />
      <FormActions>
        <SubmitButton idleLabel="Dar baixa" />
      </FormActions>
    </Form>
  );
}

export type DestinationDefaults = {
  kind: string;
  monthlyPlanCents: number | null;
  name: string;
  targetCents: number | null;
  targetDate: string | null;
};

export function DestinationFields({
  defaults,
  state,
}: {
  defaults?: DestinationDefaults;
  state: ActionState;
}) {
  const sent = submittedValues(state);
  const kind = defaults?.kind ?? "goal";
  const goal = kind === "goal";
  const savable = kind !== "bills" && kind !== "living";
  return (
    <div className="form-grid sm:grid-cols-2">
      <TextField
        defaultValue={sent.text("name", defaults?.name)}
        label="Nome"
        maxLength={60}
        minLength={2}
        name="name"
        placeholder={goal ? "Ex.: Notebook novo" : undefined}
        required
      />
      {savable ? (
        <>
          <MoneyField
            defaultValue={sent.text("target", canonical(defaults?.targetCents ?? null))}
            hint={
              kind === "reserve"
                ? "Em branco, a meta é calculada pelo seu gasto mensal e pelo perfil."
                : undefined
            }
            label="Meta"
            name="target"
            optional={!goal}
            required={goal}
          />
          {goal ? (
            <DateField
              defaultValue={sent.text("targetDate", defaults?.targetDate ?? "")}
              label="Prazo"
              name="targetDate"
              optional
            />
          ) : null}
          <MoneyField
            defaultValue={sent.text("monthlyPlan", canonical(defaults?.monthlyPlanCents ?? null))}
            hint="Quanto você pretende guardar por mês. Aparece no plano do mês."
            label="Guardar por mês"
            name="monthlyPlan"
            optional
          />
        </>
      ) : null}
    </div>
  );
}

export function GoalForm() {
  const [state, formAction] = useActionState(createGoal, initialActionState);
  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <DestinationFields state={state} />
      <FormActions>
        <SubmitButton idleLabel="Criar objetivo" />
      </FormActions>
    </Form>
  );
}
