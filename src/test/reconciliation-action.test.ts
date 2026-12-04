import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
  const chain = { eq: vi.fn(), in: vi.fn(), select: vi.fn() };
  return {
    chain,
    from: vi.fn(),
    redirect: vi.fn(),
    revalidatePath: vi.fn(),
    rows: [] as Array<{ due_date: string; gross_total: number | string; id: string }>,
    rpc: vi.fn(),
  };
});

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: vi.fn(async () => ({
    supabase: { from: mocks.from, rpc: mocks.rpc },
    workspaceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    workspaceTimezone: "America/Sao_Paulo",
  })),
}));

import { settleStatementMatches } from "@/app/cobrancas/conciliar/actions";

const novembro = "11111111-1111-4111-8111-111111111111";
const dezembro = "22222222-2222-4222-8222-222222222222";

function form(rows: Array<{ amountCents: string; chargeId: string; paidOn: string }>) {
  const data = new FormData();
  for (const row of rows) {
    data.append("chargeId", row.chargeId);
    data.append("paidOn", row.paidOn);
    data.append("paymentMethod", "Pix");
    data.append("amountCents", row.amountCents);
  }
  return data;
}

describe("baixa pela conciliação do extrato", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-04T15:00:00.000Z"), toFake: ["Date"] });
    [mocks.from, mocks.redirect, mocks.revalidatePath, mocks.rpc].forEach((mock) =>
      mock.mockReset(),
    );
    Object.values(mocks.chain).forEach((mock) => mock.mockReset());
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
    mocks.from.mockReturnValue(mocks.chain);
    mocks.chain.select.mockReturnValue(mocks.chain);
    mocks.chain.in.mockReturnValue(mocks.chain);
    let eqCalls = 0;
    mocks.chain.eq.mockImplementation(() => {
      eqCalls += 1;
      return eqCalls % 2 === 0 ? Promise.resolve({ data: mocks.rows, error: null }) : mocks.chain;
    });
    mocks.rpc.mockResolvedValue({ data: "settled", error: null });
    mocks.rows = [
      { due_date: "2026-12-10", gross_total: "1000.00", id: dezembro },
      { due_date: "2026-11-10", gross_total: 1000, id: novembro },
    ];
  });

  afterEach(() => vi.useRealTimers());

  it("dá baixa só no valor exato, do vencimento mais antigo para o mais novo", async () => {
    await expect(
      settleStatementMatches(
        form([
          { amountCents: "100000", chargeId: dezembro, paidOn: "2026-12-04" },
          { amountCents: "100000", chargeId: novembro, paidOn: "2026-12-03" },
        ]),
      ),
    ).rejects.toThrow("REDIRECT:/cobrancas/conciliar?status=reconciled");
    expect(mocks.rpc.mock.calls.map(([, args]) => args.p_charge_id)).toEqual([novembro, dezembro]);
    expect(mocks.rpc).toHaveBeenCalledWith("settle_charge_and_schedule_next", {
      p_charge_id: novembro,
      p_paid_on: "2026-12-03",
      p_payment_method: "Pix",
    });
  });

  it("pula a cobrança cujo total mudou desde a leitura do extrato", async () => {
    await expect(
      settleStatementMatches(
        form([
          { amountCents: "100000", chargeId: novembro, paidOn: "2026-12-03" },
          { amountCents: "120000", chargeId: dezembro, paidOn: "2026-12-04" },
        ]),
      ),
    ).rejects.toThrow("REDIRECT:/cobrancas/conciliar?status=reconciled-partial");
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("cobrança que já não está pendente não recebe baixa", async () => {
    mocks.rows = [];
    await expect(
      settleStatementMatches(
        form([{ amountCents: "100000", chargeId: novembro, paidOn: "2026-12-03" }]),
      ),
    ).rejects.toThrow("REDIRECT:/cobrancas/conciliar?status=reconcile-error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("data futura recusa o lote inteiro antes de qualquer baixa", async () => {
    await expect(
      settleStatementMatches(
        form([
          { amountCents: "100000", chargeId: novembro, paidOn: "2026-12-03" },
          { amountCents: "100000", chargeId: dezembro, paidOn: "2026-12-05" },
        ]),
      ),
    ).rejects.toThrow("REDIRECT:/cobrancas/conciliar?status=payment-date-invalid");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("recusa a mesma cobrança duas vezes, valor inválido e forma desconhecida", async () => {
    const repeated = form([
      { amountCents: "100000", chargeId: novembro, paidOn: "2026-12-03" },
      { amountCents: "100000", chargeId: novembro, paidOn: "2026-12-04" },
    ]);
    await expect(settleStatementMatches(repeated)).rejects.toThrow("reconcile-invalid");
    await expect(
      settleStatementMatches(
        form([{ amountCents: "10.5", chargeId: novembro, paidOn: "2026-12-03" }]),
      ),
    ).rejects.toThrow("reconcile-invalid");
    const method = form([{ amountCents: "100000", chargeId: novembro, paidOn: "2026-12-03" }]);
    method.set("paymentMethod", "Cheque voador");
    await expect(settleStatementMatches(method)).rejects.toThrow("reconcile-invalid");
    await expect(settleStatementMatches(new FormData())).rejects.toThrow("reconcile-invalid");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
