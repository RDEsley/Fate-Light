import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: vi.fn(async () => ({
    supabase: { rpc: mocks.rpc },
    workspaceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    workspaceTimezone: "America/Sao_Paulo",
  })),
}));

import { correctChargePaymentDate, correctExpensePaymentDate } from "@/app/_actions/mvp";

const chargeId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const clientId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function correction(paidOn: string, returnTo?: string) {
  const formData = new FormData();
  formData.set("id", chargeId);
  formData.set("paidOn", paidOn);
  if (returnTo) formData.set("returnTo", returnTo);
  return formData;
}

describe("correção da data de pagamento", () => {
  beforeEach(() => {
    mocks.redirect.mockReset();
    mocks.revalidatePath.mockReset();
    mocks.rpc.mockReset();
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
  });

  it("corrige pela RPC e volta para a cobrança aberta", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    await expect(correctChargePaymentDate(correction("2026-02-09"))).rejects.toThrow(
      `REDIRECT:/cobrancas?focus=${chargeId}&status=payment-date-corrected`,
    );
    expect(mocks.rpc).toHaveBeenCalledWith("correct_charge_payment_date", {
      p_charge_id: chargeId,
      p_paid_on: "2026-02-09",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("volta para a ficha do cliente quando veio de lá", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    await expect(
      correctChargePaymentDate(correction("2026-02-09", `/clientes/${clientId}`)),
    ).rejects.toThrow(`REDIRECT:/clientes/${clientId}?status=payment-date-corrected`);
  });

  it("recusa data no futuro sem chamar o banco", async () => {
    await expect(correctChargePaymentDate(correction("2999-01-01"))).rejects.toThrow(
      "REDIRECT:/cobrancas?status=payment-date-invalid",
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("recusa data vazia sem chamar o banco", async () => {
    await expect(correctChargePaymentDate(correction(""))).rejects.toThrow(
      "REDIRECT:/cobrancas?status=invalid",
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("avisa erro quando o banco recusa", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "denied" } });

    await expect(correctChargePaymentDate(correction("2026-02-09"))).rejects.toThrow(
      "REDIRECT:/cobrancas?status=error",
    );
  });
});

describe("correção da data de pagamento da despesa", () => {
  beforeEach(() => {
    mocks.redirect.mockReset();
    mocks.revalidatePath.mockReset();
    mocks.rpc.mockReset();
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
  });

  it("corrige pela RPC e volta para a despesa aberta", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    await expect(correctExpensePaymentDate(correction("2026-02-09"))).rejects.toThrow(
      `REDIRECT:/despesas?focus=${chargeId}&status=payment-date-corrected`,
    );
    expect(mocks.rpc).toHaveBeenCalledWith("correct_expense_payment_date", {
      p_expense_id: chargeId,
      p_paid_on: "2026-02-09",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("recusa data no futuro sem chamar o banco", async () => {
    await expect(correctExpensePaymentDate(correction("2999-01-01"))).rejects.toThrow(
      "REDIRECT:/despesas?status=payment-date-invalid",
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("avisa erro quando o banco recusa", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "denied" } });

    await expect(correctExpensePaymentDate(correction("2026-02-09"))).rejects.toThrow(
      "REDIRECT:/despesas?status=error",
    );
  });
});
