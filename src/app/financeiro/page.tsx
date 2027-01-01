import type { Metadata, Route } from "next";
import Link from "next/link";

import { AccountShell } from "@/app/_components/account-shell";
import { MvpStatusMessage } from "@/app/_components/mvp-status-message";
import { SubmitButton } from "@/app/_components/submit-button";
import { SettleExpenseButton } from "@/app/despesas/settle-expense-button";
import { FormPanel } from "@/components/ui/form-panel";
import { Icon } from "@/components/ui/icon";
import { SleepyMascot } from "@/components/ui/mascot";
import { Money } from "@/components/ui/money";
import {
  dayLabel,
  daysBetween,
  formatCurrency,
  formatDatePtBr,
  formatDateTimePtBr,
  isoDateInTimeZone,
} from "@/features/mvp/format";
import { percentOf } from "@/features/planning/allocation";
import { forecastPayoff } from "@/features/planning/debt";
import { loadPlanning, type PlanningData } from "@/features/planning/load";
import { nextStep } from "@/features/planning/next-step";
import { formatRate, monthsCovered, reserveTarget } from "@/features/planning/recommend";
import { planningProfiles, planningRules } from "@/features/planning/rules";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { countLabel } from "@/lib/text/count-label";

import { undoDistribution } from "./actions";
import { AllocationBar } from "./allocation-bar";
import { DebtActions, DebtForm } from "./debt-forms";
import { ActiveToggle, DestinationActions } from "./destination-actions";
import {
  BalanceForm,
  GoalForm,
  ReleaseForm,
  SettingsForm,
  StartForm,
  type SpendingDefaults,
} from "./planning-forms";
import { Simulator } from "./simulator";

export const metadata: Metadata = { title: "Planejamento financeiro" };

const billLimit = 8;

function spendingDefaults(planning: PlanningData): SpendingDefaults {
  const { company, personal } = planning.history;
  const months = Math.max(company.months, personal.months);
  return {
    company: planning.overrides.companyCents ?? company.typicalCents,
    estimatedCompany: company.typicalCents,
    estimatedPersonal: personal.typicalCents,
    note:
      months === 0
        ? "Ainda não há um mês completo de despesas pagas para estimar. Informe os valores."
        : months < planningRules.solidHistoryMonths
          ? `Estimativa fraca: só ${countLabel(months, "mês completo", "meses completos")} de histórico. Confira os valores.`
          : `Calculado pelo mês típico dos últimos ${months} meses completos. Corrija se não for a sua realidade.`,
    personal: planning.overrides.personalCents ?? personal.typicalCents,
    profile: planning.input.profile,
  };
}

export default async function PlanningPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; status?: string; undo?: string }>;
}) {
  const [parameters, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const planning = await loadPlanning(context, today);
  const { position } = planning;
  const description = "Decida o que fazer com o dinheiro que você tem.";

  if (planning.error || !planning.started || !position) {
    return (
      <AccountShell description={description} title="Planejamento financeiro">
        <MvpStatusMessage status={parameters.status} />
        {planning.error ? (
          <p className="feedback-banner feedback-banner--error" role="alert">
            Não foi possível carregar o planejamento agora. Recarregue a página.
          </p>
        ) : (
          <StartForm spending={spendingDefaults(planning)} />
        )}
      </AccountShell>
    );
  }

  const spending = spendingDefaults(planning);
  const active = planning.destinations.filter((item) => item.active);
  const inactive = planning.destinations.filter((item) => !item.active);
  const reserve = active.find((item) => item.kind === "reserve");
  const target = reserveTarget({ ...planning.input, customCents: reserve?.targetCents });
  const firstBill = planning.bills[0];
  const step = nextStep(planning.input, {
    availableCents: position.availableCents,
    checkedDaysAgo: daysBetween(position.checkedOn, today),
    firstBill: firstBill
      ? { description: firstBill.description, dueLabel: dayLabel(firstBill.dueOn, today) }
      : null,
    receivableCents: planning.receivableCents,
  });
  const openDebts = planning.debts.filter((debt) => debt.balanceCents > 0);
  const settledDebts = planning.debts.filter((debt) => debt.balanceCents === 0);
  const requestId = crypto.randomUUID();
  const plans = monthPlan(planning);

  return (
    <AccountShell
      actions={
        position.availableCents > 0 ? (
          <Link className="button button--primary" href={"/financeiro/organizar" as Route}>
            <Icon className="size-4" name="swap" /> Organizar meu dinheiro
          </Link>
        ) : null
      }
      description={description}
      title="Planejamento financeiro"
    >
      <MvpStatusMessage status={parameters.status} />

      <div className="planning-top">
        <section aria-labelledby="disponivel" className="panel-card planning-hero" id="saldo">
          <h2 id="disponivel">Disponível para decidir</h2>
          <p
            className="planning-hero__value"
            data-negative={position.availableCents < 0}
            data-financial-value
          >
            {formatCurrency(position.availableCents / 100)}
          </p>
          <AllocationBar
            parts={[
              ...active.map((item) => ({
                cents: item.heldCents,
                id: item.id,
                kind: item.kind,
                name: item.name,
              })),
              { cents: position.thirdPartyCents, id: "third", kind: "third", name: "De clientes" },
              { cents: position.availableCents, id: "free", kind: "free", name: "Disponível" },
            ]}
          />
          <details className="planning-math">
            <summary>
              Como chegamos aqui <Icon className="size-4" name="chevron-down" />
            </summary>
            <dl>
              <MathLine
                label={`Saldo informado em ${formatDatePtBr(position.checkedOn)}`}
                value={position.checkedCents}
              />
              <MathLine label="Recebido depois" sign="+" value={position.receivedCents} />
              <MathLine label="Pago depois" sign="−" value={position.paidCents} />
              {position.releasedCents ? (
                <MathLine label="Verba de clientes usada" sign="−" value={position.releasedCents} />
              ) : null}
              <MathLine label="Saldo estimado" strong value={position.balanceCents} />
              <MathLine
                label="De clientes: anúncios e repasses"
                sign="−"
                value={position.thirdPartyCents}
              />
              <MathLine label="Já separado" sign="−" value={position.separatedCents} />
              <MathLine label="Disponível" strong value={position.availableCents} />
            </dl>
            <p className="planning-note">
              Verba de anúncios e repasses são dinheiro de clientes que passa pela sua conta. Eles
              contam no saldo, mas não entram nas sugestões.
            </p>
          </details>
          <div className="planning-hero__links">
            <Link href={"/financeiro?action=balance#conferir" as Route}>Conferir saldo</Link>
            {position.thirdPartyCents ? (
              <Link href={"/financeiro?action=release#clientes" as Route}>
                Baixar verba de clientes
              </Link>
            ) : null}
          </div>
        </section>

        <section
          aria-labelledby="proximo-passo"
          className="panel-card planning-next"
          data-tone={step.tone}
        >
          <span className="planning-eyebrow">Próximo passo</span>
          {step.tone === "ok" ? <SleepyMascot /> : null}
          <h2 id="proximo-passo">{step.title}</h2>
          <p>{step.text}</p>
          {step.action ? (
            <Link className="button button--secondary" href={step.action.href as Route}>
              {step.action.label}
            </Link>
          ) : null}
        </section>
      </div>

      {parameters.action === "balance" ? (
        <FormPanel
          className="mb-4"
          defaultOpen
          description="Compare com o aplicativo do banco. A diferença vira um ajuste e não muda o resultado"
          icon="check"
          id="conferir"
          title="Conferir saldo"
        >
          <BalanceForm
            defaults={{
              amount: Math.max(position.balanceCents, 0),
              thirdParty: position.thirdPartyCents,
            }}
          />
        </FormPanel>
      ) : null}
      {parameters.action === "release" && position.thirdPartyCents ? (
        <FormPanel
          className="mb-4"
          defaultOpen
          description="A verba foi gasta em anúncios ou o repasse foi entregue"
          icon="send"
          id="clientes"
          title="Baixar verba de clientes"
        >
          <ReleaseForm heldCents={position.thirdPartyCents} requestId={requestId} />
        </FormPanel>
      ) : null}

      <section aria-labelledby="titulo-destinos" className="planning-section" id="destinos">
        <div className="planning-section__head">
          <h2 id="titulo-destinos">Destinos</h2>
          <Link
            className="button button--secondary button--small"
            href={"/financeiro?action=goal#novo-objetivo" as Route}
          >
            <Icon className="size-4" name="plus" /> Novo objetivo
          </Link>
        </div>
        {parameters.action === "goal" ? (
          <FormPanel
            className="mb-4"
            defaultOpen
            description="Uma compra, uma viagem, um imposto: dê um nome e uma meta"
            id="novo-objetivo"
            title="Novo objetivo"
          >
            <GoalForm />
          </FormPanel>
        ) : null}
        <ul className="destination-grid">
          {active.map((item) => {
            const goalCents =
              item.kind === "reserve"
                ? target.cents
                : item.kind === "bills"
                  ? planning.input.billsCents
                  : item.targetCents;
            const percent = goalCents ? Math.min(percentOf(item.heldCents, goalCents), 100) : null;
            return (
              <li className="panel-card destination-card" key={item.id}>
                <div className="destination-card__head">
                  <span className="money-dot" data-kind={item.kind} />
                  <h3>{item.name}</h3>
                </div>
                <p className="destination-card__value">
                  <Money value={item.heldCents / 100} />
                </p>
                {percent === null ? null : (
                  <div
                    aria-label={`${item.name}: ${percent}% da meta`}
                    aria-valuemax={100}
                    aria-valuemin={0}
                    aria-valuenow={percent}
                    className="destination-card__progress"
                    role="progressbar"
                  >
                    <span data-kind={item.kind} style={{ width: `${percent}%` }} />
                  </div>
                )}
                <p className="planning-note">
                  {destinationNote(item, goalCents, planning, target)}
                </p>
                <DestinationActions
                  availableCents={position.availableCents}
                  destination={item}
                  key={requestId}
                  requestId={requestId}
                />
              </li>
            );
          })}
        </ul>
        {inactive.length ? (
          <ul className="planning-lines planning-inactive">
            {inactive.map((item) => (
              <li key={item.id}>
                <span>{item.name}</span>
                <small>Desativado</small>
                <ActiveToggle destination={item} />
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section aria-labelledby="titulo-contas" className="planning-section" id="contas">
        <div className="planning-section__head">
          <h2 id="titulo-contas">Contas e dívidas</h2>
          <Link
            className="button button--secondary button--small"
            href={"/financeiro?action=debt#nova-divida" as Route}
          >
            <Icon className="size-4" name="plus" /> Cadastrar dívida
          </Link>
        </div>
        {parameters.action === "debt" ? (
          <FormPanel
            className="mb-4"
            defaultOpen
            description="Empréstimo, cartão ou parcelamento que você quer acompanhar até quitar"
            id="nova-divida"
            title="Cadastrar dívida"
          >
            <DebtForm />
          </FormPanel>
        ) : null}
        <div className="planning-columns">
          <div className="panel-card">
            <h3>A pagar nos próximos {planningRules.billsHorizonDays} dias</h3>
            {planning.bills.length ? (
              <ul className="planning-bills">
                {planning.bills.slice(0, billLimit).map((bill) => (
                  <li key={bill.id}>
                    <div>
                      <strong>{bill.description}</strong>
                      <small data-overdue={bill.dueOn < today}>
                        {bill.dueOn < today ? "Venceu em " : ""}
                        {dayLabel(bill.dueOn, today)}
                      </small>
                    </div>
                    <Money value={bill.amount} />
                    <SettleExpenseButton
                      amount={bill.amount}
                      amountLabel={formatCurrency(bill.amount)}
                      description={bill.description}
                      expenseId={bill.id}
                      paidByCompany={bill.companyPaid}
                      recurring={bill.recurring}
                      returnTo="/financeiro"
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="planning-note">Nenhuma conta vence neste período.</p>
            )}
            {planning.bills.length > billLimit ? (
              <Link className="planning-more" href="/despesas">
                Ver as {planning.bills.length} contas em Despesas
              </Link>
            ) : null}
          </div>
          <div className="panel-card">
            <h3>Dívidas</h3>
            {openDebts.length ? (
              <ul className="planning-debts">
                {openDebts.map((debt) => (
                  <DebtItem debt={debt} key={debt.id} requestId={requestId} />
                ))}
              </ul>
            ) : (
              <p className="planning-note">
                Nenhuma dívida em aberto. Cadastre um empréstimo ou parcelamento para ver quando ele
                termina e quanto um pagamento extra economiza.
              </p>
            )}
            {settledDebts.length ? (
              <ul className="planning-lines">
                {settledDebts.map((debt) => (
                  <li key={debt.id}>
                    <Icon className="size-4" name="check-circle" />
                    <span>{debt.name}</span>
                    <small>Quitada</small>
                    <DebtActions debt={debt} key={requestId} />
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      </section>

      <section aria-labelledby="titulo-plano" className="planning-section">
        <div className="planning-section__head">
          <h2 id="titulo-plano">Plano do mês</h2>
        </div>
        <div className="panel-card">
          {plans.length ? (
            <ul className="month-plan">
              {plans.map((item) => (
                <li data-tone={item.tone} key={item.id}>
                  <div>
                    <strong>{item.name}</strong>
                    <span data-financial-value>
                      {formatCurrency(item.actualCents / 100)} de{" "}
                      {formatCurrency(item.plannedCents / 100)}
                    </span>
                  </div>
                  <div
                    aria-label={`${item.name}: ${item.percent}% do planejado`}
                    aria-valuemax={100}
                    aria-valuemin={0}
                    aria-valuenow={Math.min(item.percent, 100)}
                    className="destination-card__progress"
                    role="progressbar"
                  >
                    <span
                      data-kind={item.kind}
                      style={{ width: `${Math.min(item.percent, 100)}%` }}
                    />
                  </div>
                  {item.note ? <small>{item.note}</small> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="planning-note">
              Informe o gasto mensal, ou quanto quer guardar por mês ao editar um destino, para
              comparar o planejado com o que aconteceu.
            </p>
          )}
          {planning.input.variableRevenue && planning.input.weakRevenueCents !== null ? (
            <p className="planning-note">
              Sua receita varia bastante. Por segurança, o plano conta com um mês fraco, de{" "}
              <Money value={planning.input.weakRevenueCents / 100} />, e não com a média.
            </p>
          ) : null}
        </div>
      </section>

      <FormPanel
        className="mb-4"
        description="E se eu receber… E se eu guardar todo mês… Não grava nada"
        icon="sparkles"
        id="simulador"
        title="Simulador"
        tone="violet"
      >
        <Simulator input={planning.input} />
      </FormPanel>

      <FormPanel
        className="mb-4"
        defaultOpen={parameters.action === "settings"}
        description={`Gasto do mês e perfil ${planningProfiles[planning.input.profile].label}`}
        icon="settings"
        id="ajustes"
        title="Ajustes do planejamento"
      >
        <SettingsForm spending={spending} />
      </FormPanel>

      {planning.distributions.length ? (
        <FormPanel
          className="mb-4"
          description="O que você já separou, guardou e retirou"
          icon="history"
          id="historico"
          title="Histórico"
        >
          <ul className="planning-history">
            {planning.distributions.map((item) => (
              <li data-undone={item.undone} key={item.id}>
                <details>
                  <summary>
                    <span>
                      <strong>{distributionLabel(item.kind)}</strong>
                      <small>
                        {formatDateTimePtBr(item.createdAt, context.workspaceTimezone)}
                        {item.undone ? " · desfeita" : ""}
                      </small>
                    </span>
                    <Money value={item.totalCents / 100} />
                    <Icon className="size-4" name="chevron-down" />
                  </summary>
                  <ul className="planning-lines">
                    {item.items.map((entry) => (
                      <li key={entry.name}>
                        <span>{entry.name}</span>
                        <strong data-financial-value>
                          {formatCurrency(Math.abs(entry.cents) / 100)}
                        </strong>
                      </li>
                    ))}
                  </ul>
                </details>
                {item.undone ? null : (
                  <form action={undoDistribution}>
                    <input name="id" type="hidden" value={item.id} />
                    <SubmitButton
                      className="button--small"
                      idleLabel="Desfazer"
                      pendingLabel="Desfazendo…"
                      variant="secondary"
                    />
                  </form>
                )}
              </li>
            ))}
          </ul>
        </FormPanel>
      ) : null}

      <p className="planning-note planning-disclaimer">
        As sugestões ajudam a organizar o dinheiro e seguem regras fixas. Não são consultoria
        financeira nem indicação de investimento.
      </p>
    </AccountShell>
  );
}

function MathLine({
  label,
  sign = "",
  strong = false,
  value,
}: {
  label: string;
  sign?: "" | "+" | "−";
  strong?: boolean;
  value: number;
}) {
  return (
    <div data-strong={strong}>
      <dt>{label}</dt>
      <dd data-financial-value>
        {sign ? `${sign} ` : ""}
        {formatCurrency(value / 100)}
      </dd>
    </div>
  );
}

type Destination = PlanningData["destinations"][number];

function destinationNote(
  item: Destination,
  goalCents: number | null,
  planning: PlanningData,
  target: ReturnType<typeof reserveTarget>,
) {
  const spending = planning.input.spendingCents;
  const goal = formatCurrency((goalCents ?? 0) / 100);
  if (item.kind === "bills") {
    return goalCents
      ? `As contas dos próximos ${planningRules.billsHorizonDays} dias somam ${goal}.`
      : "Nenhuma conta no período.";
  }
  if (item.kind === "living") {
    return spending
      ? `Seu mês custa ${formatCurrency(spending / 100)}, com as contas.`
      : "Informe o gasto mensal nos ajustes.";
  }
  if (item.kind === "reserve") {
    if (!goalCents) return "A meta aparece quando você informar o gasto mensal.";
    const covered = spending ? `${monthsCovered(item.heldCents, spending)} de gastos. ` : "";
    return `${covered}Meta: ${goal}${target.custom ? "" : `, ${target.count} meses`}.`;
  }
  if (!goalCents) return "Sem meta definida.";
  return `Meta: ${goal}${item.targetDate ? ` até ${formatDatePtBr(item.targetDate)}` : ""}.`;
}

function distributionLabel(kind: string) {
  if (kind === "withdrawal") return "Retirada";
  return kind === "deposit" ? "Guardado" : "Separação";
}

function DebtItem({ debt, requestId }: { debt: PlanningData["debts"][number]; requestId: string }) {
  const payoff = forecastPayoff(debt.balanceCents, debt.rate, debt.installmentCents);
  const paid = Math.max(debt.initialCents - debt.balanceCents, 0);
  const percent = percentOf(paid, debt.initialCents);
  return (
    <li>
      <div className="planning-debts__head">
        <strong>{debt.name}</strong>
        <Money value={debt.balanceCents / 100} />
      </div>
      <div
        aria-label={`${debt.name}: ${percent}% quitado`}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={percent}
        className="destination-card__progress"
        role="progressbar"
      >
        <span data-kind="investment" style={{ width: `${percent}%` }} />
      </div>
      <p className="planning-note" data-over={!payoff}>
        {payoff
          ? `Parcela de ${formatCurrency(debt.installmentCents / 100)}${debt.rate ? `, juros de ${formatRate(debt.rate)} ao mês` : ", sem juros"}. Termina em ${countLabel(payoff.months, "mês", "meses")}${payoff.interestCents ? `, com ${formatCurrency(payoff.interestCents / 100)} de juros` : ""}.`
          : "A parcela não cobre os juros do mês: a dívida não diminui."}
        {debt.linked ? "" : " A parcela ainda não está em Despesas."}
      </p>
      <DebtActions debt={debt} key={requestId} />
    </li>
  );
}

function monthPlan(planning: PlanningData) {
  const spending = planning.input.spendingCents;
  const rows = [
    ...(spending
      ? [
          {
            actualCents: planning.history.paidThisMonthCents,
            id: "spending",
            kind: "living",
            limit: true,
            name: "Gasto do mês",
            plannedCents: spending,
          },
        ]
      : []),
    ...planning.destinations
      .filter((item) => item.active && item.monthlyPlanCents)
      .map((item) => ({
        actualCents: Math.max(item.savedThisMonthCents, 0),
        id: item.id,
        kind: item.kind as string,
        limit: false,
        name: item.name,
        plannedCents: item.monthlyPlanCents ?? 0,
      })),
  ];
  return rows.map((row) => {
    const percent = percentOf(row.actualCents, row.plannedCents);
    const over = row.actualCents - row.plannedCents;
    const left = formatCurrency(Math.abs(over) / 100);
    if (!row.limit) {
      return {
        ...row,
        note: over >= 0 ? "Meta do mês cumprida." : `Faltam ${left}.`,
        percent,
        tone: "",
      };
    }
    if (over > 0) return { ...row, note: `Passou ${left} do planejado.`, percent, tone: "over" };
    return percent >= planningRules.planWarningPercent
      ? { ...row, note: `Atenção: restam ${left} para o mês.`, percent, tone: "near" }
      : { ...row, note: `Restam ${left} para o mês.`, percent, tone: "" };
  });
}
