import {
  matchStatement,
  payerNameScore,
  type ReconcilableCharge,
  type SettledCharge,
} from "@/features/reconciliation/match";
import type { StatementEntry } from "@/features/reconciliation/ofx";

// Clientes e valores fictícios.
function charge(overrides: Partial<ReconcilableCharge> & { id: string }): ReconcilableCharge {
  return {
    amountCents: 100_000,
    clientId: "client-joao",
    clientName: "João Teste",
    description: "Mensalidade",
    dueDate: "2026-12-10",
    payerNames: ["João Teste", "Teste Alimentos LTDA"],
    taxId: null,
    ...overrides,
  };
}

function entry(overrides: Partial<StatementEntry> = {}): StatementEntry {
  return {
    amountCents: 100_000,
    bankId: "B1",
    memo: "PIX TRANSF JOAO TESTE04/12",
    postedOn: "2026-12-04",
    ...overrides,
  };
}

const none: SettledCharge[] = [];

describe("nome do pagador", () => {
  it("ignora acento, palavras de extrato e casa nome cortado", () => {
    expect(payerNameScore("PIX TRANSF JOAO TESTE04/12", ["João Teste"], null)).toBe(2);
    expect(payerNameScore("PIX TRANSF MARIA SOUZ", ["Maria Souza"], null)).toBe(2);
    expect(payerNameScore("PIX TRANSF LTDA", ["Teste Alimentos LTDA"], null)).toBe(0);
    expect(payerNameScore("PIX 11222333000181", ["Outro"], "11222333000181")).toBe(3);
  });
});

describe("conciliação do extrato", () => {
  it("pré-marca só valor exato, nome que confere e data coerente", () => {
    const [match] = matchStatement([entry()], [charge({ id: "c1" })], none);
    expect(match.status).toBe("matched");
    expect(match.suggestedChargeId).toBe("c1");
    expect(match.paymentMethod).toBe("Pix");
  });

  it("valor diferente nunca vira candidato", () => {
    const [match] = matchStatement([entry({ amountCents: 99_999 })], [charge({ id: "c1" })], none);
    expect(match.status).toBe("no-match");
    expect(match.candidates).toEqual([]);
    // O pagador tem cobrança pendente com outro valor: aparece só como aviso.
    expect(match.otherAmount).toEqual({ chargeId: "c1" });
  });

  it("valor exato sem nome vai para conferência, sem marcar", () => {
    const [match] = matchStatement(
      [entry({ memo: "PIX TRANSF FULANO" })],
      [charge({ id: "c1" })],
      none,
    );
    expect(match.status).toBe("review");
    expect(match.suggestedChargeId).toBeNull();
    expect(match.candidates.map((candidate) => candidate.chargeId)).toEqual(["c1"]);
  });

  it("dois ciclos pendentes do mesmo cliente e valor pedem escolha, o mais antigo primeiro", () => {
    const [match] = matchStatement(
      [entry({ postedOn: "2026-12-12" })],
      [charge({ dueDate: "2026-12-10", id: "dez" }), charge({ dueDate: "2026-11-10", id: "nov" })],
      none,
    );
    expect(match.status).toBe("review");
    expect(match.candidates.map((candidate) => candidate.chargeId)).toEqual(["nov", "dez"]);
  });

  it("pagamento muito antes do vencimento não pega o ciclo seguinte", () => {
    const [match] = matchStatement(
      [entry({ postedOn: "2026-12-04" })],
      [charge({ dueDate: "2027-02-10", id: "fev" })],
      none,
    );
    expect(match.status).toBe("no-match");
  });

  it("cobrança sem data prevista vale para qualquer data do extrato", () => {
    const [match] = matchStatement(
      [entry({ postedOn: "2026-12-04" })],
      [charge({ dueDate: null, id: "sem-data" })],
      none,
    );
    expect(match.candidates[0]).toMatchObject({ chargeId: "sem-data", daysFromDue: 0 });
  });

  it("atraso longo continua candidato, mas sem pré-marcar", () => {
    const [match] = matchStatement(
      [entry({ postedOn: "2026-12-04" })],
      [charge({ dueDate: "2026-08-10", id: "ago" })],
      none,
    );
    expect(match.status).toBe("review");
    expect(match.candidates[0]?.chargeId).toBe("ago");
  });

  it("pagamento já registrado não é sugerido de novo", () => {
    const settled: SettledCharge[] = [
      {
        amountCents: 100_000,
        clientId: "client-joao",
        clientName: "João Teste",
        paidOn: "2026-12-05",
        payerNames: ["João Teste"],
        taxId: null,
      },
    ];
    // A próxima mensalidade do mesmo cliente e valor está pendente: sem a checagem, o
    // extrato reimportado daria baixa nela com o dinheiro de dezembro.
    const [match] = matchStatement(
      [entry()],
      [charge({ dueDate: "2027-01-10", id: "jan" })],
      settled,
    );
    expect(match.status).toBe("already-paid");
    expect(match.suggestedChargeId).toBeNull();
  });

  it("recebimento igual de outro pagador vira aviso, não bloqueio", () => {
    const settled: SettledCharge[] = [
      {
        amountCents: 100_000,
        clientId: "client-maria",
        clientName: "Maria Exemplo",
        paidOn: "2026-12-04",
        payerNames: ["Maria Exemplo"],
        taxId: null,
      },
    ];
    const [match] = matchStatement([entry()], [charge({ id: "c1" })], settled);
    expect(match.status).toBe("review");
    expect(match.duplicateOf).toEqual({ clientName: "Maria Exemplo", paidOn: "2026-12-04" });
  });

  it("duas entradas não disputam a mesma cobrança", () => {
    const matches = matchStatement(
      [entry({ bankId: "B1" }), entry({ bankId: "B2", postedOn: "2026-12-05" })],
      [charge({ id: "c1" })],
      none,
    );
    expect(matches.map((match) => match.status)).toEqual(["review", "review"]);
  });

  it("saídas do extrato ficam de fora", () => {
    expect(
      matchStatement([entry({ amountCents: -100_000 })], [charge({ id: "c1" })], none),
    ).toEqual([]);
  });

  it("CPF/CNPJ na descrição confirma o pagador", () => {
    const [match] = matchStatement(
      [entry({ memo: "TED 11222333000181" })],
      [charge({ id: "c1", taxId: "11222333000181" })],
      none,
    );
    expect(match.status).toBe("matched");
  });
});
