import { readPaymentSource } from "@/features/mvp/payment-source";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("readPaymentSource", () => {
  it("não manda nada quando o formulário não pergunta a origem", () => {
    expect(readPaymentSource(form({}), 300_000)).toEqual({ args: {}, ok: true });
  });

  it("conta da empresa marca a despesa como paga pela empresa", () => {
    expect(readPaymentSource(form({ paidFrom: "company" }), 300_000)).toEqual({
      args: { p_paid_by_company: true },
      ok: true,
    });
  });

  it("dinheiro pessoal não pede quem pagou", () => {
    expect(
      readPaymentSource(form({ outsideSource: "personal", paidFrom: "outside" }), 300_000),
    ).toEqual({
      args: { p_outside_payer: undefined, p_outside_source: "personal", p_paid_by_company: false },
      ok: true,
    });
  });

  it("empréstimo e outra pessoa exigem o nome", () => {
    const loan = readPaymentSource(form({ outsideSource: "loan", paidFrom: "outside" }), 300_000);
    expect(loan).toMatchObject({ field: "outsidePayer", ok: false });
    const other = readPaymentSource(
      form({ outsidePayer: " Ana ", outsideSource: "third_party", paidFrom: "outside" }),
      300_000,
    );
    expect(other).toEqual({
      args: { p_outside_payer: "Ana", p_outside_source: "third_party", p_paid_by_company: false },
      ok: true,
    });
  });

  it("divide 3000 em 2500 da empresa e 500 de empréstimo", () => {
    const result = readPaymentSource(
      form({
        companyAmount: "2500.00",
        outsidePayer: "Pessoa Exemplo",
        outsideSource: "loan",
        paidFrom: "split",
      }),
      300_000,
    );
    expect(result).toEqual({
      args: {
        p_company_amount: 2500,
        p_outside_payer: "Pessoa Exemplo",
        p_outside_source: "loan",
      },
      ok: true,
    });
  });

  it("recusa parte da empresa zerada ou igual ao total", () => {
    for (const companyAmount of ["", "0.00", "3000.00", "3500.00"]) {
      expect(
        readPaymentSource(
          form({ companyAmount, outsideSource: "personal", paidFrom: "split" }),
          300_000,
        ),
      ).toMatchObject({ field: "companyAmount", ok: false });
    }
  });
});
