import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  insert: vi.fn(),
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: vi.fn(async () => ({
    supabase: { from: mocks.from, rpc: mocks.rpc },
    workspaceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  })),
}));

import { applyServiceToClient, editClientService } from "@/app/_actions/client-services";
import { initialActionState } from "@/lib/forms/action-state";

const workspaceId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const clientId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/** Contrato do cenário: início 04/12, R$ 1.000 na assinatura, ciclos todo dia 10. */
function serviceForm(entry?: { amount: string; dueDate: string }) {
  const formData = new FormData();
  const fields: Record<string, string> = {
    additionalFee: "",
    additionalFeeNature: "revenue",
    billingType: "monthly",
    clientId,
    clientEntityId: "",
    description: "",
    discountType: "none",
    discountValue: "0",
    installmentCount: "1",
    listPrice: "1000.00",
    mediaBudget: "",
    name: "Consultoria fictícia",
    nextDueDate: "2027-01-10",
    notes: "",
    serviceId: "",
    startDate: "2026-12-04",
  };
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  if (entry) {
    formData.set("chargeEntry", "on");
    formData.set("entryAmount", entry.amount);
    formData.set("entryDueDate", entry.dueDate);
  }
  return formData;
}

describe("applyServiceToClient com cobrança de entrada", () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
    mocks.rpc.mockResolvedValue({ data: "service-id", error: null });
    mocks.from.mockReturnValue({ insert: mocks.insert });
    mocks.insert.mockResolvedValue({ error: null });
  });

  it("aceita serviço de R$ 0,00 sem o atalho de cortesia e chega até a RPC", async () => {
    const form = serviceForm();
    form.set("listPrice", "0.00");
    await expect(applyServiceToClient(initialActionState, form)).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=service-created#cobrancas-pendentes`,
    );
    expect(mocks.rpc).toHaveBeenCalledWith(
      "apply_service_to_client",
      expect.objectContaining({ p_list_price: 0 }),
    );
  });

  it("sem entrada, não cria cobrança além da que a RPC gera", async () => {
    await expect(applyServiceToClient(initialActionState, serviceForm())).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=service-created#cobrancas-pendentes`,
    );
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("cria a entrada avulsa com o valor exato, fora da agenda do serviço", async () => {
    await expect(
      applyServiceToClient(
        initialActionState,
        serviceForm({ amount: "1000.00", dueDate: "2026-12-04" }),
      ),
    ).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=service-created-with-entry#cobrancas-pendentes`,
    );

    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.from).toHaveBeenCalledWith("charges");
    expect(mocks.insert).toHaveBeenCalledTimes(1);
    expect(mocks.insert).toHaveBeenCalledWith({
      client_entity_id: null,
      client_id: clientId,
      // Sem vínculo de agenda: quitar a entrada não pode avançar o ciclo do serviço.
      client_service_id: null,
      company_revenue: 1000,
      description: "Entrada — Consultoria fictícia",
      due_date: "2026-12-04",
      notes: "Cobrança de entrada registrada ao aplicar o serviço.",
      status: "pending",
      workspace_id: workspaceId,
    });
  });

  it("preserva centavos da entrada", async () => {
    await expect(
      applyServiceToClient(
        initialActionState,
        serviceForm({ amount: "270.97", dueDate: "2026-12-04" }),
      ),
    ).rejects.toThrow(/service-created-with-entry/);
    expect(mocks.insert.mock.calls[0]?.[0]).toMatchObject({ company_revenue: 270.97 });
  });

  it.each([
    ["no dia do primeiro vencimento", "2027-01-10"],
    ["depois do primeiro vencimento", "2027-02-10"],
  ])("recusa entrada %s, antes de criar o serviço", async (_label, dueDate) => {
    const result = await applyServiceToClient(
      initialActionState,
      serviceForm({ amount: "1000.00", dueDate }),
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.entryDueDate).toMatch(/antes do primeiro vencimento/);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it.each([
    ["zerada", "0.00"],
    ["vazia", ""],
    ["negativa", "-10.00"],
    ["com três casas", "10.005"],
  ])("recusa entrada %s sem criar o serviço", async (_label, amount) => {
    const result = await applyServiceToClient(
      initialActionState,
      serviceForm({ amount, dueDate: "2026-12-04" }),
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.entryAmount).toBeDefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("não cria a entrada quando a RPC do serviço falha", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "x" } });
    const result = await applyServiceToClient(
      initialActionState,
      serviceForm({ amount: "1000.00", dueDate: "2026-12-04" }),
    );
    expect(result.status).toBe("error");
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("avisa sem devolver o formulário quando só a entrada falha", async () => {
    mocks.insert.mockResolvedValue({ error: { code: "42501", message: "x" } });
    await expect(
      applyServiceToClient(
        initialActionState,
        serviceForm({ amount: "1000.00", dueDate: "2026-12-04" }),
      ),
    ).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=service-created-entry-failed#cobrancas-pendentes`,
    );
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
});

describe("editClientService e o vínculo com o catálogo", () => {
  const catalogId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const recordId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const update = vi.fn();
  const eq = vi.fn();

  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    update.mockReset();
    eq.mockReset();
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
    mocks.rpc.mockResolvedValue({ data: "updated", error: null });
    mocks.from.mockReturnValue({ update });
    update.mockReturnValue({ eq });
    // Primeiro .eq devolve a si mesmo; o segundo resolve a consulta.
    eq.mockImplementationOnce(() => ({ eq })).mockResolvedValueOnce({ error: null });
  });

  function editForm(serviceId: string) {
    const form = serviceForm();
    form.set("id", recordId);
    form.set("serviceId", serviceId);
    return form;
  }

  it("troca o item do catálogo filtrando pelo serviço e pelo workspace", async () => {
    await expect(editClientService(initialActionState, editForm(catalogId))).rejects.toThrow(
      /service-updated/,
    );
    expect(mocks.from).toHaveBeenCalledWith("client_services");
    expect(update).toHaveBeenCalledWith({ service_id: catalogId });
    expect(eq).toHaveBeenNthCalledWith(1, "id", recordId);
    expect(eq).toHaveBeenNthCalledWith(2, "workspace_id", workspaceId);
  });

  it("desliga o vínculo quando o serviço vira personalizado", async () => {
    await expect(editClientService(initialActionState, editForm(""))).rejects.toThrow(
      /service-updated/,
    );
    expect(update).toHaveBeenCalledWith({ service_id: null });
  });
});
