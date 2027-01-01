import { describe, expect, it } from "vitest";

import { amountInText } from "@/features/alerts/amount-in-text";

describe("valor citado no texto do lembrete", () => {
  it.each([
    ["Cobrar R$ 1.609.60 da clínica", 1609.6],
    ["Cobrar R$ 1.609,60.", 1609.6],
    ["Pagar r$50", 50],
    ["Reservar R$ 1.500", 1500],
  ])("%s", (text, expected) => expect(amountInText(text)).toBe(expected));

  it("ignora número sem cifrão e valor zero", () => {
    expect(amountInText("Ligar às 14.30")).toBeNull();
    expect(amountInText("R$ 0,00")).toBeNull();
  });
});
