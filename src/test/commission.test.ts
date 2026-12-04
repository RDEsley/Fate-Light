import {
  computeExcessCommission,
  percentToHundredths,
  proratedThresholdCents,
} from "@/features/mvp/commission";

describe("comissão sobre excedente", () => {
  it("usa limite proporcional no primeiro período (28 de 31 dias)", () => {
    expect(proratedThresholdCents(3_000_000, 28, 31)).toBe(2_709_677);
  });

  it("calcula 2% sobre o que passar do limite proporcional", () => {
    const result = computeExcessCommission({
      baseCents: 4_000_000,
      coveredDays: 28,
      monthDays: 31,
      rateHundredths: 200,
      thresholdCents: 3_000_000,
    });
    expect(result).toEqual({
      commissionCents: 25_806,
      excessCents: 1_290_323,
      thresholdCents: 2_709_677,
    });
  });

  it("mês cheio usa o limite inteiro", () => {
    const result = computeExcessCommission({
      baseCents: 3_500_000,
      rateHundredths: 200,
      thresholdCents: 3_000_000,
    });
    expect(result.commissionCents).toBe(10_000);
  });

  it("sem excedente não há comissão", () => {
    const result = computeExcessCommission({
      baseCents: 2_900_000,
      rateHundredths: 200,
      thresholdCents: 3_000_000,
    });
    expect(result).toEqual({ commissionCents: 0, excessCents: 0, thresholdCents: 3_000_000 });
  });

  it("base exatamente no limite não gera comissão", () => {
    expect(
      computeExcessCommission({ baseCents: 3_000_000, rateHundredths: 200, thresholdCents: 3_000_000 })
        .commissionCents,
    ).toBe(0);
  });

  it("converte o percentual digitado", () => {
    expect(percentToHundredths("2.5")).toBe(250);
    expect(percentToHundredths("2,00")).toBe(200);
    expect(percentToHundredths("")).toBe(0);
  });
});
