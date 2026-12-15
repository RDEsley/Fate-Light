import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const actionMocks = vi.hoisted(() => {
  const chain = {
    eq: vi.fn(),
    insert: vi.fn(),
    select: vi.fn(),
    single: vi.fn(),
    update: vi.fn(),
  };
  return {
    chain,
    from: vi.fn(),
    redirect: vi.fn(),
    remove: vi.fn(),
    revalidatePath: vi.fn(),
    rpc: vi.fn(),
    storageFrom: vi.fn(),
  };
});

vi.mock("next/cache", () => ({ revalidatePath: actionMocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: actionMocks.redirect }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: vi.fn(async () => ({
    supabase: {
      from: actionMocks.from,
      rpc: actionMocks.rpc,
      storage: { from: actionMocks.storageFrom },
    },
    workspaceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  })),
}));

import {
  deletePaidFinancialRecord,
  markChargePaid,
  markExpensePaid,
  stopExpenseRecurrence,
} from "@/app/_actions/mvp";

const chargeId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const clientId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("financial hardening actions", () => {
  beforeEach(() => {
    Object.values(actionMocks).forEach((value) => {
      if (typeof value === "function" && "mockReset" in value) value.mockReset();
    });
    Object.values(actionMocks.chain).forEach((mock) => mock.mockReset());
    actionMocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
    actionMocks.from.mockReturnValue(actionMocks.chain);
    actionMocks.storageFrom.mockReturnValue({ remove: actionMocks.remove });
    actionMocks.remove.mockResolvedValue({ error: null });
  });

  it("marca cobrança paga e revalida retorno seguro do cliente", async () => {
    actionMocks.rpc.mockResolvedValue({ data: "settled", error: null });
    const formData = new FormData();
    formData.set("id", chargeId);
    formData.set("paymentMethod", "Pix");
    formData.set("returnTo", `/clientes/${clientId}`);

    await expect(markChargePaid(formData)).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=paid`,
    );
    expect(actionMocks.rpc).toHaveBeenCalledWith("settle_charge_and_schedule_next", {
      p_charge_id: chargeId,
      p_payment_method: "Pix",
    });
    const paths = actionMocks.revalidatePath.mock.calls.map(([path, type]) =>
      type ? `${path}:${type}` : path,
    );
    expect(paths).toEqual(
      expect.arrayContaining([
        "/dashboard",
        "/historico",
        "/cobrancas",
        "/clientes",
        "/clientes/[clientId]:page",
        `/clientes/${clientId}`,
      ]),
    );
  });

  it("envia o valor adicional recebido junto, com natureza e descrição", async () => {
    actionMocks.rpc.mockResolvedValue({ data: null, error: null });
    const formData = new FormData();
    formData.set("id", chargeId);
    formData.set("paymentMethod", "Pix");
    formData.set("extraAmount", "250.50");
    formData.set("extraNature", "passthrough");
    formData.set("extraDescription", "  Comissão por vendas  ");

    await expect(markChargePaid(formData)).rejects.toThrow("REDIRECT:/cobrancas?status=paid-extra");
    expect(actionMocks.rpc).toHaveBeenCalledWith("settle_charge_and_schedule_next", {
      p_charge_id: chargeId,
      p_extra_amount: 250.5,
      p_extra_description: "Comissão por vendas",
      p_extra_is_revenue: false,
      p_payment_method: "Pix",
    });
  });

  it("extra zerado é o mesmo que nenhum extra", async () => {
    actionMocks.rpc.mockResolvedValue({ data: null, error: null });
    const formData = new FormData();
    formData.set("id", chargeId);
    formData.set("paymentMethod", "Pix");
    formData.set("extraAmount", "0");
    formData.set("extraNature", "revenue");

    await expect(markChargePaid(formData)).rejects.toThrow("REDIRECT:/cobrancas?status=paid");
    expect(actionMocks.rpc).toHaveBeenCalledWith("settle_charge_and_schedule_next", {
      p_charge_id: chargeId,
      p_payment_method: "Pix",
    });
  });

  it.each([
    ["valor negativo", { extraAmount: "-10" }],
    ["fração de centavo", { extraAmount: "10.005" }],
    ["descrição curta", { extraAmount: "10", extraDescription: "x" }],
  ])("recusa extra inválido (%s) antes de receber", async (_label, fields) => {
    const formData = new FormData();
    formData.set("id", chargeId);
    formData.set("paymentMethod", "Pix");
    formData.set("returnTo", "/alertas");
    for (const [key, value] of Object.entries(fields)) formData.set(key, value);

    await expect(markChargePaid(formData)).rejects.toThrow(
      "REDIRECT:/alertas?status=extra-invalid",
    );
    expect(actionMocks.rpc).not.toHaveBeenCalled();
  });

  it("revalida ficha dinâmica mesmo pagando em /cobrancas sem clientId", async () => {
    actionMocks.rpc.mockResolvedValue({ data: "settled", error: null });
    const formData = new FormData();
    formData.set("id", chargeId);
    formData.set("paymentMethod", "Pix");

    await expect(markChargePaid(formData)).rejects.toThrow("REDIRECT:/cobrancas?status=paid");
    const paths = actionMocks.revalidatePath.mock.calls.map(([path, type]) =>
      type ? `${path}:${type}` : path,
    );
    expect(paths).toEqual(
      expect.arrayContaining(["/clientes/[clientId]:page", "/cobrancas", "/dashboard"]),
    );
  });

  it("ignora returnTo inseguro em markChargePaid", async () => {
    actionMocks.rpc.mockResolvedValue({ data: "settled", error: null });
    const formData = new FormData();
    formData.set("id", chargeId);
    formData.set("paymentMethod", "Pix");
    formData.set("returnTo", "https://evil.example");

    await expect(markChargePaid(formData)).rejects.toThrow("REDIRECT:/cobrancas?status=paid");
  });

  it("exclui cobrança paga, limpa storage e revalida superfícies", async () => {
    actionMocks.rpc.mockResolvedValue({
      data: { object_paths: ["ws/fiscal/charge/1.pdf"], status: "deleted" },
      error: null,
    });
    const formData = new FormData();
    formData.set("id", chargeId);
    formData.set("recordType", "charge");
    formData.set("returnTo", "/cobrancas");

    await expect(deletePaidFinancialRecord(formData)).rejects.toThrow(
      "REDIRECT:/cobrancas?status=paid-deleted",
    );
    expect(actionMocks.rpc).toHaveBeenCalledWith("delete_paid_financial_record", {
      p_record_id: chargeId,
      p_record_type: "charge",
    });
    expect(actionMocks.remove).toHaveBeenCalledWith(["ws/fiscal/charge/1.pdf"]);
  });

  it("avisa limpeza pendente quando o Storage falha após exclusão financeira", async () => {
    actionMocks.rpc.mockResolvedValue({
      data: { object_paths: ["ws/fiscal/charge/2.pdf"], status: "deleted" },
      error: null,
    });
    actionMocks.remove.mockResolvedValue({ error: { message: "storage down" } });
    const formData = new FormData();
    formData.set("id", chargeId);
    formData.set("recordType", "charge");
    formData.set("returnTo", "/cobrancas");

    await expect(deletePaidFinancialRecord(formData)).rejects.toThrow(
      "REDIRECT:/cobrancas?status=paid-deleted-storage-pending",
    );
  });

  it("liquida despesa pela RPC de recorrência", async () => {
    actionMocks.rpc.mockResolvedValue({
      data: { scheduled: true, status: "settled" },
      error: null,
    });
    const formData = new FormData();
    formData.set("id", chargeId);

    await expect(markExpensePaid(formData)).rejects.toThrow(
      "REDIRECT:/despesas?status=expense-next-scheduled",
    );
    expect(actionMocks.rpc).toHaveBeenCalledWith("settle_expense_and_schedule_next", {
      p_expense_id: chargeId,
    });
  });

  it("grava a forma de pagamento da despesa e recusa forma inválida", async () => {
    actionMocks.rpc.mockResolvedValue({ data: { status: "settled" }, error: null });
    const formData = new FormData();
    formData.set("id", chargeId);
    formData.set("paymentMethod", "Cartão");

    await expect(markExpensePaid(formData)).rejects.toThrow("REDIRECT:/despesas?status=paid");
    expect(actionMocks.rpc).toHaveBeenCalledWith("settle_expense_and_schedule_next", {
      p_expense_id: chargeId,
      p_payment_method: "Cartão",
    });

    actionMocks.rpc.mockClear();
    formData.set("paymentMethod", "x");
    await expect(markExpensePaid(formData)).rejects.toThrow("REDIRECT:/despesas?status=error");
    expect(actionMocks.rpc).not.toHaveBeenCalled();
  });

  it("divide o pagamento conferindo a parte da empresa contra o valor do banco", async () => {
    actionMocks.rpc.mockResolvedValue({ data: { status: "settled" }, error: null });
    const maybeSingle = vi.fn().mockResolvedValue({ data: { amount: "3000.00" }, error: null });
    actionMocks.chain.select.mockReturnValue(actionMocks.chain);
    actionMocks.chain.eq.mockReturnValue({ ...actionMocks.chain, maybeSingle });
    const formData = new FormData();
    formData.set("id", chargeId);
    formData.set("paidFrom", "split");
    formData.set("companyAmount", "2500.00");
    formData.set("outsideSource", "loan");
    formData.set("outsidePayer", "Pessoa Exemplo");

    await expect(markExpensePaid(formData)).rejects.toThrow("REDIRECT:/despesas?status=paid");
    expect(actionMocks.chain.eq).toHaveBeenCalledWith(
      "workspace_id",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    expect(actionMocks.rpc).toHaveBeenCalledWith("settle_expense_and_schedule_next", {
      p_company_amount: 2500,
      p_expense_id: chargeId,
      p_outside_payer: "Pessoa Exemplo",
      p_outside_source: "loan",
    });

    // Parte da empresa igual ao total não é divisão: nada é pago.
    actionMocks.rpc.mockClear();
    formData.set("companyAmount", "3000.00");
    await expect(markExpensePaid(formData)).rejects.toThrow(
      "REDIRECT:/despesas?status=expense-payment-source-invalid",
    );
    expect(actionMocks.rpc).not.toHaveBeenCalled();
  });

  it("recusa nota fiscal inválida antes de pagar a despesa", async () => {
    const formData = new FormData();
    formData.set("id", chargeId);
    formData.set("returnTo", "/alertas");
    formData.set("invoice", new File(["não é pdf"], "nota.pdf", { type: "application/pdf" }));

    await expect(markExpensePaid(formData)).rejects.toThrow(
      "REDIRECT:/alertas?status=invoice-invalid",
    );
    expect(actionMocks.rpc).not.toHaveBeenCalled();
  });

  it("encerra recorrência mensal de despesa", async () => {
    actionMocks.rpc.mockResolvedValue({
      data: { status: "stopped", updated: 2 },
      error: null,
    });
    const formData = new FormData();
    formData.set("id", chargeId);

    await expect(stopExpenseRecurrence(formData)).rejects.toThrow(
      /REDIRECT:\/despesas\?focus=[0-9a-f-]+&status=expense-recurrence-stopped/,
    );
  });
});
