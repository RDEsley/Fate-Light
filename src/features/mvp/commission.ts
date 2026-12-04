/**
 * Comissão variável "% sobre o que passar de X". Tudo em centavos inteiros: nenhuma regra
 * financeira passa por ponto flutuante acumulado.
 */
export type ExcessCommissionInput = {
  /** Faturamento do cliente no período, em centavos. */
  baseCents: number;
  /** Dias cobertos no período. Só no primeiro período, quando ele não é um mês cheio. */
  coveredDays?: number | null;
  /** Dias do mês de referência (28 a 31). */
  monthDays?: number | null;
  /** Percentual em centésimos de ponto: 2% = 200, 2,5% = 250. */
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

/** Divide inteiros arredondando meio centavo para cima (base positiva). */
function divideRounded(numerator: number, denominator: number): number {
  return Math.floor((numerator * 2 + denominator) / (denominator * 2));
}

/** Limite proporcional aos dias cobertos; sem dias informados, vale o limite cheio. */
export function proratedThresholdCents(
  thresholdCents: number,
  coveredDays?: number | null,
  monthDays?: number | null,
): number {
  if (!coveredDays || !monthDays || coveredDays >= monthDays) return thresholdCents;
  return divideRounded(thresholdCents * coveredDays, monthDays);
}

/** Sem excedente não há comissão: o resultado é zero, nunca negativo. */
export function computeExcessCommission(input: ExcessCommissionInput): ExcessCommission {
  const thresholdCents = proratedThresholdCents(
    input.thresholdCents,
    input.coveredDays,
    input.monthDays,
  );
  const excessCents = Math.max(0, input.baseCents - thresholdCents);
  const commissionCents =
    excessCents === 0 ? 0 : divideRounded(excessCents * input.rateHundredths, 10_000);
  return { commissionCents, excessCents, thresholdCents };
}

/** Converte o canônico do PercentField ("2.5") em centésimos de ponto (250). */
export function percentToHundredths(value: string): number {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) : 0;
}
