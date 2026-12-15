import { vi } from "vitest";

vi.mock("server-only", () => ({}));

import { describePaidFrom } from "@/app/despesas/expense-row";

const base = {
  amount: 3000,
  companyPaidAmount: null,
  outsidePayer: null,
  outsideSource: null,
  paidByCompany: true,
};

describe("describePaidFrom", () => {
  it("diz conta da empresa quando nada foi registrado", () => {
    expect(describePaidFrom(base)).toBe("Conta da empresa");
  });

  it("mantém a grafia do nome de quem emprestou na divisão", () => {
    const text = describePaidFrom({
      ...base,
      companyPaidAmount: 2500,
      outsidePayer: "Ana Souza",
      outsideSource: "loan",
    });
    expect(text).toContain("por fora (empréstimo de Ana Souza)");
  });

  it("separa o nome de quem pagou sem emendar na frase", () => {
    const text = describePaidFrom({
      ...base,
      outsidePayer: "Ana",
      outsideSource: "third_party",
      paidByCompany: false,
    });
    expect(text).toBe("Fora da conta da empresa · Outra pessoa pagou · Ana");
  });
});
