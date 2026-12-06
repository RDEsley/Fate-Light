import {
  commissionDaysProblem,
  computeExcessCommission,
  percentToHundredths,
  proratedThresholdCents,
  computePercentCommission,
  readCommissionTerms,
} from "@/features/mvp/commission";
import { MONEY_MAX_CENTS } from "@/features/mvp/money";

describe("termos de comissão lembrados no cliente", () => {
  it("lê limite e percentual no formato dos campos", () => {
    expect(readCommissionTerms("10000.00", "2.5")).toEqual({ rate: 2.5, threshold: 10000 });
    expect(readCommissionTerms("0", "100")).toEqual({ rate: 100, threshold: 0 });
    // Sem limite, a comissão vale sobre o valor inteiro.
    expect(readCommissionTerms("", "5")).toEqual({ rate: 5, threshold: 0 });
  });

  it("ignora termos incompletos ou fora do intervalo em vez de arredondar", () => {
    expect(readCommissionTerms("1000.00", "")).toBeNull();
    expect(readCommissionTerms("1000.00", "0")).toBeNull();
    expect(readCommissionTerms("1000.00", "100.01")).toBeNull();
    expect(readCommissionTerms("1.000,00", "2")).toBeNull();
    expect(readCommissionTerms("1000.005", "2")).toBeNull();
  });
});

describe("comissão sobre excedente", () => {
  it("usa limite proporcional no primeiro período (28 de 31 dias)", () => {
    expect(proratedThresholdCents(3_000_000, 28, 31)).toBe(2_709_677);
  });

  it("calcula 2% sobre o que passar do limite proporcional", () => {
    expect(
      computeExcessCommission({
        baseCents: 4_000_000,
        coveredDays: 28,
        monthDays: 31,
        rateHundredths: 200,
        thresholdCents: 3_000_000,
      }),
    ).toEqual({ commissionCents: 25_806, excessCents: 1_290_323, thresholdCents: 2_709_677 });
  });

  it("mês cheio usa o limite inteiro", () => {
    expect(
      computeExcessCommission({
        baseCents: 3_500_000,
        rateHundredths: 200,
        thresholdCents: 3_000_000,
      })?.commissionCents,
    ).toBe(10_000);
  });

  it("dias cobertos iguais aos do mês valem como mês cheio", () => {
    expect(proratedThresholdCents(3_000_000, 31, 31)).toBe(3_000_000);
  });

  it("sem excedente não há comissão", () => {
    expect(
      computeExcessCommission({
        baseCents: 2_900_000,
        rateHundredths: 200,
        thresholdCents: 3_000_000,
      }),
    ).toEqual({ commissionCents: 0, excessCents: 0, thresholdCents: 3_000_000 });
  });

  it("base exatamente no limite não gera comissão", () => {
    expect(
      computeExcessCommission({
        baseCents: 3_000_000,
        rateHundredths: 200,
        thresholdCents: 3_000_000,
      })?.commissionCents,
    ).toBe(0);
  });

  it("arredonda meio centavo para cima, e só ele", () => {
    // 25 centavos de excedente × 2% = 0,5 centavo → 1; 24 × 2% = 0,48 → 0.
    expect(
      computeExcessCommission({ baseCents: 125, rateHundredths: 200, thresholdCents: 100 })
        ?.commissionCents,
    ).toBe(1);
    expect(
      computeExcessCommission({ baseCents: 124, rateHundredths: 200, thresholdCents: 100 })
        ?.commissionCents,
    ).toBe(0);
  });

  it("não perde centavos perto do teto monetário", () => {
    const result = computeExcessCommission({
      baseCents: MONEY_MAX_CENTS,
      rateHundredths: 9_999,
      thresholdCents: 0,
    });
    // 999.999.999.999.999 × 9.999 / 10.000 = 999.899.999.999.999,0001 centavos. Em Number,
    // o produto intermediário passaria de 2^53 e o resultado sairia errado.
    expect(result?.commissionCents).toBe(999_899_999_999_999);
    expect(Number.isSafeInteger(result?.commissionCents)).toBe(true);
  });

  it("recusa entrada inválida em vez de calcular errado", () => {
    const base = { baseCents: 4_000_000, thresholdCents: 3_000_000 };
    expect(computeExcessCommission({ ...base, rateHundredths: 0 })).toBeNull();
    expect(computeExcessCommission({ ...base, rateHundredths: 10_001 })).toBeNull();
    expect(computeExcessCommission({ ...base, baseCents: -1, rateHundredths: 200 })).toBeNull();
    expect(computeExcessCommission({ ...base, baseCents: 0.5, rateHundredths: 200 })).toBeNull();
    // Dias cobertos sem dias do mês cairiam no limite cheio: comissão maior que a combinada.
    expect(computeExcessCommission({ ...base, coveredDays: 28, rateHundredths: 200 })).toBeNull();
    expect(
      computeExcessCommission({ ...base, coveredDays: 32, monthDays: 31, rateHundredths: 200 }),
    ).toBeNull();
  });

  it("explica o problema dos dias", () => {
    expect(commissionDaysProblem(null, null)).toBeNull();
    expect(commissionDaysProblem(28, null)).toBe("missing-month-days");
    expect(commissionDaysProblem(10, 27)).toBe("month-days");
    expect(commissionDaysProblem(0, 31)).toBeNull();
    expect(commissionDaysProblem(32, 31)).toBe("covered-out-of-range");
    expect(commissionDaysProblem(28, 31)).toBeNull();
  });

  it("converte o percentual digitado sem erro de ponto flutuante", () => {
    expect(percentToHundredths("2.5")).toBe(250);
    expect(percentToHundredths("2,00")).toBe(200);
    expect(percentToHundredths("1.15")).toBe(115);
    expect(percentToHundredths("0.07")).toBe(7);
    expect(percentToHundredths("")).toBe(0);
    expect(percentToHundredths("abc")).toBe(0);
    expect(percentToHundredths("1.234")).toBe(0);
  });
});

describe("comissão por percentual", () => {
  it("calcula o percentual sobre o valor informado, em qualquer faixa", () => {
    expect(computePercentCommission(1_000_000, 500)).toBe(50_000);
    expect(computePercentCommission(12_345, 250)).toBe(309);
  });

  it("não oferece valor sem base ou com percentual inválido", () => {
    expect(computePercentCommission(null, 500)).toBeNull();
    expect(computePercentCommission(0, 500)).toBeNull();
    expect(computePercentCommission(1_000_000, 0)).toBeNull();
  });
});
