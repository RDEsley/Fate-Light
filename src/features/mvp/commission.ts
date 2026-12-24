/**
 * Comissão variável "% sobre o que passar de X". Tudo em centavos inteiros, com BigInt nas
 * multiplicações: perto do teto de numeric(15,2) o produto passaria de
 * Number.MAX_SAFE_INTEGER e perderia centavos em silêncio.
 */
export type ExcessCommissionInput = {
  /** Faturamento do cliente no período, em centavos. */
  baseCents: number;
  /** Dias cobertos no período. Só no primeiro período, quando ele não é um mês cheio. */
  coveredDays?: number | null;
  /** Dias do mês de referência (28 a 31). Obrigatório quando há dias cobertos. */
  monthDays?: number | null;
  /** Percentual em centésimos de ponto: 2% = 200, 2,5% = 250. Até 100% (10.000). */
  rateHundredths: number;
  /** Limite mensal a partir do qual há comissão, em centavos. */
  thresholdCents: number;
};

export type ExcessCommission = {
  commissionCents: number;
  excessCents: number;
  /** Limite efetivo, já proporcional quando o período é parcial. */
  thresholdCents: number;
};

export type CommissionDaysProblem = "covered-out-of-range" | "missing-month-days" | "month-days";

/** Divide inteiros não negativos arredondando meio centavo para cima. */
export function divideRounded(numerator: bigint, denominator: bigint): number {
  return Number((numerator * 2n + denominator) / (denominator * 2n));
}

const isCents = (value: number) => Number.isSafeInteger(value) && value >= 0;

/**
 * Confere os dias do período parcial. Dias cobertos sem dias do mês não podem cair no limite
 * cheio sem aviso: a comissão sairia maior do que a combinada.
 */
export function commissionDaysProblem(
  coveredDays?: number | null,
  monthDays?: number | null,
): CommissionDaysProblem | null {
  if (!coveredDays && !monthDays) return null;
  if (!monthDays) return "missing-month-days";
  if (!Number.isInteger(monthDays) || monthDays < 28 || monthDays > 31) return "month-days";
  if (!coveredDays) return null;
  if (!Number.isInteger(coveredDays) || coveredDays < 1 || coveredDays > monthDays) {
    return "covered-out-of-range";
  }
  return null;
}

/** Limite proporcional aos dias cobertos; sem período parcial, vale o limite cheio. */
export function proratedThresholdCents(
  thresholdCents: number,
  coveredDays?: number | null,
  monthDays?: number | null,
): number {
  if (!coveredDays || !monthDays || coveredDays >= monthDays) return thresholdCents;
  return divideRounded(BigInt(thresholdCents) * BigInt(coveredDays), BigInt(monthDays));
}

/**
 * Sem excedente não há comissão: o resultado é zero, nunca negativo. Entrada inválida
 * (centavos fora do inteiro seguro, percentual fora de 0–100%, dias incoerentes) devolve
 * `null` para a interface não oferecer valor nenhum.
 */
export function computeExcessCommission(input: ExcessCommissionInput): ExcessCommission | null {
  if (!isCents(input.baseCents) || !isCents(input.thresholdCents)) return null;
  if (!Number.isInteger(input.rateHundredths)) return null;
  if (input.rateHundredths <= 0 || input.rateHundredths > 10_000) return null;
  if (commissionDaysProblem(input.coveredDays, input.monthDays)) return null;
  const thresholdCents = proratedThresholdCents(
    input.thresholdCents,
    input.coveredDays,
    input.monthDays,
  );
  const excessCents = Math.max(0, input.baseCents - thresholdCents);
  const commissionCents =
    excessCents === 0
      ? 0
      : divideRounded(BigInt(excessCents) * BigInt(input.rateHundredths), 10_000n);
  return { commissionCents, excessCents, thresholdCents };
}

/** Converte o canônico do PercentField ("2.5") em centésimos de ponto (250). */
export function percentToHundredths(value: string): number {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return 0;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export type CommissionTerms = {
  /** Percentual em pontos (2,5% = 2.5), com até duas casas. */
  rate: number;
  /** Limite mensal em reais, com até duas casas. Zero quando a comissão vale sobre tudo. */
  threshold: number;
};

/**
 * Lê os termos da calculadora para lembrar no cliente. Formato estrito, como os campos enviam
 * ("10000.00" e "2.5"): o que não bate é ignorado, nunca arredondado para algo que a pessoa
 * não digitou.
 */
export function readCommissionTerms(threshold: string, rate: string): CommissionTerms | null {
  // Limite em branco é comissão sobre o valor inteiro: limite zero.
  const thresholdMatch = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(threshold.trim() || "0");
  const rateHundredths = percentToHundredths(rate);
  if (!thresholdMatch || rateHundredths <= 0 || rateHundredths > 10_000) return null;
  return {
    rate: rateHundredths / 100,
    threshold: Number(`${thresholdMatch[1]}.${(thresholdMatch[2] ?? "").padEnd(2, "0")}`),
  };
}

/**
 * Comissão simples: percentual sobre um valor de referência informado na hora (vendas do mês,
 * verba gerida, o que o contrato disser). Sem limite: é o caso comum, e serve a qualquer
 * faixa de valor. `null` quando falta valor ou o percentual é inválido.
 */
export function computePercentCommission(
  baseCents: number | null,
  rateHundredths: number,
): number | null {
  if (baseCents === null || baseCents <= 0) return null;
  const result = computeExcessCommission({ baseCents, rateHundredths, thresholdCents: 0 });
  return result ? result.commissionCents : null;
}
