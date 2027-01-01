import { planningRules } from "./rules";

/** Juros de um mês. A taxa vem em milésimos de ponto percentual: 2,5% ao mês é 2500. */
export function monthlyInterest(balanceCents: number, rate: number) {
  return Number((BigInt(balanceCents) * BigInt(rate) + 50_000n) / 100_000n);
}

export type Payoff = { interestCents: number; months: number };

const maxMonths = 600;

/** Meses e juros até quitar; `null` quando a parcela não cobre os juros e a dívida não diminui. */
export function forecastPayoff(
  balanceCents: number,
  rate: number,
  installmentCents: number,
): Payoff | null {
  let balance = balanceCents;
  let interestCents = 0;
  let months = 0;
  while (balance > 0) {
    const interest = monthlyInterest(balance, rate);
    if (installmentCents <= interest || months >= maxMonths) return null;
    interestCents += interest;
    balance = Math.max(balance + interest - installmentCents, 0);
    months += 1;
  }
  return { interestCents, months };
}

/** O que um pagamento extra hoje economiza em juros e em meses. */
export function extraPaymentSavings(
  debt: { balanceCents: number; installmentCents: number; rate: number },
  extraCents: number,
): Payoff | null {
  const before = forecastPayoff(debt.balanceCents, debt.rate, debt.installmentCents);
  const after = forecastPayoff(
    Math.max(debt.balanceCents - extraCents, 0),
    debt.rate,
    debt.installmentCents,
  );
  if (!before || !after) return null;
  return {
    interestCents: before.interestCents - after.interestCents,
    months: before.months - after.months,
  };
}

export function isExpensive(rate: number) {
  return rate >= planningRules.highMonthlyRate;
}
