import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const lifecycleMocks = vi.hoisted(() => {
  const chain = {
    eq: vi.fn(),
    insert: vi.fn(),
    is: vi.fn(),
    limit: vi.fn(),
    select: vi.fn(),
    maybeSingle: vi.fn(),
    single: vi.fn(),
    update: vi.fn(),
  };
  return {
    chain,
    from: vi.fn(),
    redirect: vi.fn(),
    revalidatePath: vi.fn(),
    rpc: vi.fn(),
  };
});

vi.mock("next/cache", () => ({ revalidatePath: lifecycleMocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: lifecycleMocks.redirect }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: vi.fn(async () => ({
    supabase: { from: lifecycleMocks.from, rpc: lifecycleMocks.rpc },
    workspaceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    workspaceTimezone: "America/Sao_Paulo",
  })),
}));

import {
  archiveExpenseCategory,
  cancelCharge,
  cancelDomain,
  createExpense,
  deleteClientService,
  deleteDomain,
  deleteOperationalRecord,
  reactivateDomain,
  renewDomain,
  restoreServiceCycle,
  restoreSingleServiceCharges,
  setClientServiceState,
  stopExpenseRecurrence,
  updateDomain,
} from "@/app/_actions/mvp";
import { initialActionState } from "@/lib/forms/action-state";

const clientId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const recordId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

describe("operational lifecycle actions", () => {
  beforeEach(() => {
    Object.values(lifecycleMocks).forEach((value) => {
      if (typeof value === "function" && "mockReset" in value) value.mockReset();
    });
    Object.values(lifecycleMocks.chain).forEach((mock) => mock.mockReset());
    lifecycleMocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
    lifecycleMocks.from.mockReturnValue(lifecycleMocks.chain);
    lifecycleMocks.chain.update.mockReturnValue(lifecycleMocks.chain);
    lifecycleMocks.chain.eq.mockReturnValue(lifecycleMocks.chain);
    lifecycleMocks.chain.is.mockReturnValue(lifecycleMocks.chain);
    lifecycleMocks.chain.limit.mockReturnValue(lifecycleMocks.chain);
    lifecycleMocks.chain.select.mockReturnValue(lifecycleMocks.chain);
    lifecycleMocks.chain.single.mockResolvedValue({ data: { id: recordId }, error: null });
    lifecycleMocks.rpc.mockResolvedValue({ data: "deleted", error: null });
  });

  const serviceForm = (state: string) => {
    const formData = new FormData();
    formData.set("clientId", clientId);
    formData.set("id", recordId);
    formData.set("state", state);
    return formData;
  };

  it.each([
    ["paused", "service-paused"],
    ["active", "service-resumed"],
    ["ended", "service-ended"],
  ])("muda o serviço para %s pela RPC que também repõe o ciclo", async (state, status) => {
    lifecycleMocks.rpc.mockResolvedValue({
      data: { client_id: clientId, scheduled: state === "active", status: "updated" },
      error: null,
    });

    await expect(setClientServiceState(serviceForm(state))).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=${status}`,
    );
    expect(lifecycleMocks.rpc).toHaveBeenCalledWith("set_client_service_state", {
      p_service_id: recordId,
      p_state: state,
    });
    // A situação não é mais gravada direto na tabela: a retomada precisa repor o ciclo junto.
    expect(lifecycleMocks.chain.update).not.toHaveBeenCalled();
  });

  it("editar o domínio mantém a empresa arquivada quando o formulário não a oferece", async () => {
    const formData = new FormData();
    formData.set("id", recordId);
    formData.set("clientId", clientId);
    formData.set("cost", "");
    formData.set("domain", "exemplo.com.br");
    formData.set("expiresOn", "2027-05-10");
    formData.set("notes", "");
    formData.set("paymentResponsibility", "Empresa");
    formData.set("registrar", "");

    await expect(updateDomain(initialActionState, formData)).rejects.toThrow(
      "status=domain-updated",
    );
    expect(lifecycleMocks.chain.update.mock.calls[0][0]).not.toHaveProperty("client_entity_id");
    expect(lifecycleMocks.chain.eq).toHaveBeenCalledWith("client_id", clientId);

    // Com o campo na tela, "Geral" continua tirando o vínculo.
    formData.set("clientEntityId", "");
    await expect(updateDomain(initialActionState, formData)).rejects.toThrow(
      "status=domain-updated",
    );
    expect(lifecycleMocks.chain.update.mock.calls[1][0]).toMatchObject({ client_entity_id: null });
  });

  it("recusa serviço de outro cliente ou que o banco não encontrou", async () => {
    lifecycleMocks.rpc.mockResolvedValue({
      data: { client_id: recordId, status: "updated" },
      error: null,
    });
    await expect(setClientServiceState(serviceForm("paused"))).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=service-error`,
    );

    lifecycleMocks.rpc.mockResolvedValue({ data: { status: "not_found" }, error: null });
    await expect(setClientServiceState(serviceForm("paused"))).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=service-error`,
    );
  });

  it.each([
    ["scheduled", "service-cycle-restored"],
    ["already_pending", "service-cycle-present"],
    ["blocked", "service-cycle-blocked"],
  ])("repõe o ciclo de um serviço sem cobrança pendente (%s)", async (result, status) => {
    lifecycleMocks.rpc.mockResolvedValue({
      data: { client_id: clientId, status: result },
      error: null,
    });
    const formData = new FormData();
    formData.set("clientId", clientId);
    formData.set("id", recordId);

    await expect(restoreServiceCycle(formData)).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=${status}`,
    );
    expect(lifecycleMocks.rpc).toHaveBeenCalledWith("restore_service_cycle", {
      p_service_id: recordId,
    });
  });

  it("cancela pela RPC e, por padrão, pede o próximo ciclo", async () => {
    lifecycleMocks.rpc.mockResolvedValue({
      data: { client_id: clientId, scheduled: true, status: "cancelled" },
      error: null,
    });
    const formData = new FormData();
    formData.set("id", recordId);
    formData.set("code", "client_withdrew");
    formData.set("reason", "Cliente desistiu");

    await expect(cancelCharge(formData)).rejects.toThrow(
      `REDIRECT:/cobrancas?focus=${recordId}&status=cancelled-next-scheduled`,
    );
    expect(lifecycleMocks.rpc).toHaveBeenCalledWith("cancel_charge", {
      p_charge_id: recordId,
      p_reason: "Cliente desistiu",
      p_reason_code: "client_withdrew",
      p_schedule_next: true,
    });
  });

  it("respeita a caixa desmarcada e não cancela o que já não está pendente", async () => {
    lifecycleMocks.rpc.mockResolvedValue({
      data: { client_id: clientId, scheduled: false, status: "cancelled" },
      error: null,
    });
    const formData = new FormData();
    formData.set("id", recordId);
    formData.set("code", "client_withdrew");
    formData.set("reason", "Cliente desistiu");
    formData.set("scheduleNextField", "1");

    await expect(cancelCharge(formData)).rejects.toThrow(
      `REDIRECT:/cobrancas?focus=${recordId}&status=cancelled`,
    );
    expect(lifecycleMocks.rpc).toHaveBeenLastCalledWith(
      "cancel_charge",
      expect.objectContaining({ p_schedule_next: false }),
    );

    lifecycleMocks.rpc.mockResolvedValue({ data: { status: "not_pending" }, error: null });
    await expect(cancelCharge(formData)).rejects.toThrow(
      `REDIRECT:/cobrancas?focus=${recordId}&status=error`,
    );
  });

  it("recusa um estado de serviço fora do contrato", async () => {
    const formData = new FormData();
    formData.set("clientId", clientId);
    formData.set("id", recordId);
    formData.set("state", "cancelled");

    await expect(setClientServiceState(formData)).rejects.toThrow(
      "REDIRECT:/clientes?status=service-error",
    );
    expect(lifecycleMocks.rpc).not.toHaveBeenCalled();
  });

  it("exclui serviço e cobranças não pagas pela RPC em cascata", async () => {
    const formData = new FormData();
    formData.set("clientId", clientId);
    formData.set("id", recordId);

    await expect(deleteClientService(formData)).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=deleted`,
    );
    expect(lifecycleMocks.rpc).toHaveBeenCalledWith("delete_client_service_cascade", {
      p_force: false,
      p_service_id: recordId,
    });
  });

  it("só força a exclusão quando o formulário pede explicitamente", async () => {
    const formData = new FormData();
    formData.set("clientId", clientId);
    formData.set("id", recordId);
    formData.set("force", "on");

    await expect(deleteClientService(formData)).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=deleted`,
    );
    expect(lifecycleMocks.rpc).toHaveBeenCalledWith("delete_client_service_cascade", {
      p_force: true,
      p_service_id: recordId,
    });
  });

  it("avisa quando a exclusão do serviço é bloqueada por cobrança paga", async () => {
    lifecycleMocks.rpc.mockResolvedValue({ data: "blocked", error: null });
    const formData = new FormData();
    formData.set("clientId", clientId);
    formData.set("id", recordId);

    await expect(deleteClientService(formData)).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=service-delete-blocked`,
    );
  });

  it("preserva o serviço enquanto houver nota fiscal anexada", async () => {
    lifecycleMocks.rpc.mockResolvedValue({ data: "documents_attached", error: null });
    const formData = new FormData();
    formData.set("clientId", clientId);
    formData.set("id", recordId);
    formData.set("force", "on");

    await expect(deleteClientService(formData)).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=service-documents-attached`,
    );
  });

  it("ancora a despesa já paga na data informada, não no momento do cadastro", async () => {
    lifecycleMocks.chain.insert.mockReturnValue({
      select: () => ({
        single: async () => ({ data: { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" }, error: null }),
      }),
    });
    const formData = new FormData();
    formData.set("amount", "89.90");
    formData.set("category", "hosting");
    formData.set("clientId", "");
    formData.set("description", "Hospedagem de junho");
    formData.set("dueDate", "2026-06-10");
    formData.set("enableRecurrence", "");
    formData.set("expenseType", "fixed");
    formData.set("notes", "");
    formData.set("status", "paid");

    await expect(createExpense(initialActionState, formData)).rejects.toThrow(
      /REDIRECT:\/despesas\?focus=[0-9a-f-]+&status=created/,
    );
    const [payload] = lifecycleMocks.chain.insert.mock.calls.at(-1) as [{ paid_at: string }];
    expect(payload.paid_at).toBe("2026-06-10T12:00:00.000Z");
  });

  describe("categoria própria da despesa (ADR-0034)", () => {
    const expenseForm = (category: string) => {
      const formData = new FormData();
      formData.set("amount", "450");
      formData.set("category", category);
      formData.set("clientId", "");
      formData.set("description", "Mesa no coworking");
      formData.set("dueDate", "2026-06-10");
      formData.set("enableRecurrence", "");
      formData.set("expenseType", "variable");
      formData.set("notes", "");
      formData.set("status", "pending");
      return formData;
    };

    beforeEach(() => {
      lifecycleMocks.chain.insert.mockReturnValue({
        select: () => ({
          single: async () => ({
            data: { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" },
            error: null,
          }),
        }),
      });
    });

    it("guarda o nome novo com a primeira letra maiúscula e o salva como opção", async () => {
      lifecycleMocks.chain.limit.mockResolvedValue({ data: [{ name: "Cowork*" }], error: null });

      await expect(createExpense(initialActionState, expenseForm("  coworking "))).rejects.toThrow(
        /REDIRECT:\/despesas\?focus=[0-9a-f-]+&status=created/,
      );

      const payloads = lifecycleMocks.chain.insert.mock.calls.map(([payload]) => payload);
      expect(payloads).toContainEqual(expect.objectContaining({ category: "Coworking" }));
      expect(payloads).toContainEqual({
        name: "Coworking",
        workspace_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      });
      expect(lifecycleMocks.from).toHaveBeenCalledWith("expense_categories");
    });

    it("reaproveita a opção salva com outra grafia em vez de criar outra", async () => {
      lifecycleMocks.chain.limit.mockResolvedValue({ data: [{ name: "Coworking" }], error: null });

      await expect(createExpense(initialActionState, expenseForm("COWORKING"))).rejects.toThrow(
        /REDIRECT:\/despesas\?focus=[0-9a-f-]+&status=created/,
      );

      const payloads = lifecycleMocks.chain.insert.mock.calls.map(([payload]) => payload);
      expect(payloads).toHaveLength(1);
      expect(payloads[0]).toEqual(expect.objectContaining({ category: "Coworking" }));
    });

    it("rótulo de categoria padrão digitado vira o código, sem nova opção", async () => {
      await expect(createExpense(initialActionState, expenseForm("hospedagem"))).rejects.toThrow(
        /REDIRECT:\/despesas\?focus=[0-9a-f-]+&status=created/,
      );

      const payloads = lifecycleMocks.chain.insert.mock.calls.map(([payload]) => payload);
      expect(payloads).toEqual([expect.objectContaining({ category: "hosting" })]);
      expect(lifecycleMocks.from).not.toHaveBeenCalledWith("expense_categories");
    });

    it("tirar uma categoria da lista só arquiva a opção", async () => {
      lifecycleMocks.chain.maybeSingle.mockResolvedValue({ data: { id: recordId }, error: null });

      await expect(archiveExpenseCategory(recordId)).resolves.toEqual({ ok: true });
      expect(lifecycleMocks.from).toHaveBeenCalledWith("expense_categories");
      expect(lifecycleMocks.chain.update).toHaveBeenCalledWith(
        expect.objectContaining({ active: false }),
      );

      lifecycleMocks.chain.maybeSingle.mockResolvedValue({ data: null, error: null });
      await expect(archiveExpenseCategory(recordId)).resolves.toEqual(
        expect.objectContaining({ ok: false }),
      );
      await expect(archiveExpenseCategory("inválido")).resolves.toEqual(
        expect.objectContaining({ ok: false }),
      );
    });
  });

  it("recusa despesa já paga com data no futuro", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-10T15:00:00.000Z"));
    const formData = new FormData();
    formData.set("amount", "89.90");
    formData.set("category", "hosting");
    formData.set("clientId", "");
    formData.set("description", "Hospedagem de julho");
    formData.set("dueDate", "2026-07-10");
    formData.set("enableRecurrence", "");
    formData.set("expenseType", "fixed");
    formData.set("notes", "");
    formData.set("status", "paid");

    const result = await createExpense(initialActionState, formData);
    vi.useRealTimers();

    expect(result.status).toBe("error");
    expect(result.fieldErrors?.dueDate).toMatch(/data futura/);
    expect(lifecycleMocks.chain.insert).not.toHaveBeenCalled();
    expect(lifecycleMocks.rpc).not.toHaveBeenCalled();
  });

  it("cria despesa mensal pela RPC de recorrência", async () => {
    lifecycleMocks.rpc.mockResolvedValue({
      data: { expense_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", status: "created" },
      error: null,
    });
    const formData = new FormData();
    formData.set("amount", "89.90");
    formData.set("category", "hosting");
    formData.set("clientId", "");
    formData.set("description", "Hospedagem mensal");
    formData.set("dueDate", "2026-06-10");
    formData.set("enableRecurrence", "on");
    formData.set("expenseType", "fixed");
    formData.set("notes", "");
    formData.set("status", "pending");

    await expect(createExpense(initialActionState, formData)).rejects.toThrow(
      /REDIRECT:\/despesas\?focus=[0-9a-f-]+&status=created/,
    );
    expect(lifecycleMocks.rpc).toHaveBeenCalledWith(
      "create_expense_with_recurrence",
      expect.objectContaining({
        p_enable_recurrence: true,
        p_expense_type: "fixed",
      }),
    );
    expect(lifecycleMocks.chain.insert).not.toHaveBeenCalled();
  });

  it("cancelar, excluir e parar de repetir voltam para a lista com os filtros", async () => {
    const formData = new FormData();
    formData.set("id", recordId);
    formData.set("code", "client_withdrew");
    formData.set("reason", "Cliente desistiu");
    formData.set("returnTo", "/cobrancas?state=overdue&page=2");
    lifecycleMocks.rpc.mockResolvedValue({
      data: { client_id: clientId, scheduled: false, status: "cancelled" },
      error: null,
    });
    await expect(cancelCharge(formData)).rejects.toThrow(
      `REDIRECT:/cobrancas?state=overdue&page=2&focus=${recordId}&status=cancelled`,
    );

    const deletion = new FormData();
    deletion.set("clientId", "");
    deletion.set("id", recordId);
    deletion.set("recordType", "expense");
    deletion.set("returnTo", "/despesas?q=hospedagem&scope=company");
    lifecycleMocks.rpc.mockResolvedValue({ data: "deleted", error: null });
    await expect(deleteOperationalRecord(deletion)).rejects.toThrow(
      "REDIRECT:/despesas?q=hospedagem&scope=company&status=deleted",
    );

    lifecycleMocks.rpc.mockResolvedValue({ data: { status: "stopped" }, error: null });
    await expect(stopExpenseRecurrence(deletion)).rejects.toThrow(
      `REDIRECT:/despesas?q=hospedagem&scope=company&focus=${recordId}&status=expense-recurrence-stopped`,
    );
  });

  it("ações de domínio voltam para a lista filtrada e ignoram destino externo", async () => {
    const formData = new FormData();
    formData.set("id", recordId);
    formData.set("returnTo", "/dominios?state=expiring");
    await expect(cancelDomain(formData)).rejects.toThrow(
      `REDIRECT:/dominios?state=expiring&focus=${recordId}&undo=domain.${recordId}&status=domain-cancelled`,
    );
    await expect(reactivateDomain(formData)).rejects.toThrow(
      `REDIRECT:/dominios?state=expiring&focus=${recordId}&status=domain-reactivated`,
    );
    await expect(deleteDomain(formData)).rejects.toThrow(
      "REDIRECT:/dominios?state=expiring&status=domain-deleted",
    );

    formData.set("returnTo", "https://evil.example/dominios");
    await expect(deleteDomain(formData)).rejects.toThrow(
      "REDIRECT:/dominios?status=domain-deleted",
    );
  });

  it("usa a RPC protegida para excluir somente registros elegíveis", async () => {
    const formData = new FormData();
    formData.set("clientId", "");
    formData.set("id", recordId);
    formData.set("recordType", "charge");

    await expect(deleteOperationalRecord(formData)).rejects.toThrow(
      "REDIRECT:/cobrancas?status=deleted",
    );
    expect(lifecycleMocks.rpc).toHaveBeenCalledWith("delete_workspace_record", {
      p_record_id: recordId,
      p_record_type: "charge",
    });
  });

  it("devolve à ficha do cliente quando a cobrança é excluída por lá", async () => {
    const formData = new FormData();
    formData.set("clientId", clientId);
    formData.set("id", recordId);
    formData.set("recordType", "charge");

    await expect(deleteOperationalRecord(formData)).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=deleted`,
    );
  });

  it("exclui todas as parcelas pendentes quando a escolha pede", async () => {
    lifecycleMocks.rpc.mockResolvedValue({
      data: { deleted: 3, service_removed: false, status: "deleted" },
      error: null,
    });
    const formData = new FormData();
    formData.set("clientId", clientId);
    formData.set("id", recordId);
    formData.set("recordType", "charge");
    formData.set("scope", "installments");

    await expect(deleteOperationalRecord(formData)).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=installments-deleted`,
    );
    expect(lifecycleMocks.rpc).toHaveBeenCalledTimes(1);
    expect(lifecycleMocks.rpc).toHaveBeenCalledWith("delete_pending_installments", {
      p_charge_id: recordId,
    });
  });

  it("avisa quando as parcelas levaram o serviço junto ou foram barradas", async () => {
    const formData = new FormData();
    formData.set("id", recordId);
    formData.set("recordType", "charge");
    formData.set("scope", "installments");

    lifecycleMocks.rpc.mockResolvedValue({
      data: { deleted: 4, service_removed: true, status: "deleted" },
      error: null,
    });
    await expect(deleteOperationalRecord(formData)).rejects.toThrow(
      "REDIRECT:/cobrancas?status=installments-deleted-service",
    );

    lifecycleMocks.rpc.mockResolvedValue({ data: { status: "blocked" }, error: null });
    await expect(deleteOperationalRecord(formData)).rejects.toThrow(
      "REDIRECT:/cobrancas?status=delete-blocked",
    );
  });

  it("recria as parcelas de uma venda única que ficou sem cobrança", async () => {
    const formData = new FormData();
    formData.set("clientId", clientId);
    formData.set("id", recordId);

    lifecycleMocks.rpc.mockResolvedValue({ data: "restored", error: null });
    await expect(restoreSingleServiceCharges(formData)).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=service-charges-restored`,
    );
    expect(lifecycleMocks.rpc).toHaveBeenCalledWith("restore_single_service_charges", {
      p_service_id: recordId,
    });

    lifecycleMocks.rpc.mockResolvedValue({ data: "blocked", error: null });
    await expect(restoreSingleServiceCharges(formData)).rejects.toThrow(
      `REDIRECT:/clientes/${clientId}?status=service-charges-blocked`,
    );
  });

  it("para e volta a acompanhar um domínio sem apagar o registro", async () => {
    const formData = new FormData();
    formData.set("id", recordId);

    await expect(cancelDomain(formData)).rejects.toThrow(
      /REDIRECT:\/dominios\?focus=[0-9a-f-]+&undo=domain\.[0-9a-f-]+&status=domain-cancelled/,
    );
    expect(lifecycleMocks.chain.update).toHaveBeenLastCalledWith({ status: "cancelled" });
    expect(lifecycleMocks.chain.eq).toHaveBeenCalledWith("status", "active");

    await expect(reactivateDomain(formData)).rejects.toThrow(
      /REDIRECT:\/dominios\?focus=[0-9a-f-]+&status=domain-reactivated/,
    );
    expect(lifecycleMocks.chain.update).toHaveBeenLastCalledWith({ status: "active" });
    // Só reativa o que está cancelado, e sempre dentro do workspace da sessão.
    expect(lifecycleMocks.chain.eq).toHaveBeenCalledWith("status", "cancelled");
    expect(lifecycleMocks.chain.eq).toHaveBeenCalledWith(
      "workspace_id",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
  });

  it("avisa quando o domínio a reativar não existe ou não está cancelado", async () => {
    lifecycleMocks.chain.single.mockResolvedValue({ data: null, error: null });
    const formData = new FormData();
    formData.set("id", recordId);

    await expect(reactivateDomain(formData)).rejects.toThrow("REDIRECT:/dominios?status=error");

    const invalid = new FormData();
    invalid.set("id", "não-é-uuid");
    await expect(reactivateDomain(invalid)).rejects.toThrow("REDIRECT:/dominios?status=error");
  });

  it("renova o domínio por um ano a partir do vencimento mostrado na tela", async () => {
    lifecycleMocks.chain.maybeSingle.mockResolvedValue({ data: { id: recordId }, error: null });
    const formData = new FormData();
    formData.set("id", recordId);
    formData.set("expiresOn", "2028-02-29");

    await expect(renewDomain(formData)).rejects.toThrow(
      `REDIRECT:/dominios?focus=${recordId}&status=domain-renewed`,
    );
    // 29/02 de ano bissexto vira o último dia de fevereiro do ano seguinte.
    expect(lifecycleMocks.chain.update).toHaveBeenCalledWith({ expires_on: "2029-02-28" });
    expect(lifecycleMocks.chain.eq).toHaveBeenCalledWith("expires_on", "2028-02-29");
    expect(lifecycleMocks.chain.eq).toHaveBeenCalledWith("status", "active");
  });

  it("não renova duas vezes quando o vencimento já mudou", async () => {
    lifecycleMocks.chain.maybeSingle.mockResolvedValue({ data: null, error: null });
    const formData = new FormData();
    formData.set("id", recordId);
    formData.set("expiresOn", "2027-03-10");

    await expect(renewDomain(formData)).rejects.toThrow(
      "REDIRECT:/dominios?status=domain-renew-stale",
    );
  });

  it("renova por vários anos e lança a despesa só quando pedido", async () => {
    lifecycleMocks.chain.maybeSingle.mockResolvedValue({
      data: {
        client_entity_id: null,
        client_id: clientId,
        cost: "39.90",
        domain: "exemplo.com.br",
        id: recordId,
      },
      error: null,
    });
    lifecycleMocks.chain.insert.mockReturnValue(lifecycleMocks.chain);
    const formData = new FormData();
    formData.set("id", recordId);
    formData.set("expiresOn", "2027-03-10");
    formData.set("years", "3");

    await expect(renewDomain(formData)).rejects.toThrow(
      `REDIRECT:/dominios?focus=${recordId}&status=domain-renewed`,
    );
    expect(lifecycleMocks.chain.update).toHaveBeenCalledWith({ expires_on: "2030-03-10" });
    expect(lifecycleMocks.chain.insert).not.toHaveBeenCalled();

    formData.set("registerExpense", "on");
    await expect(renewDomain(formData)).rejects.toThrow(
      `REDIRECT:/dominios?focus=${recordId}&status=domain-renewed-with-expense`,
    );
    expect(lifecycleMocks.chain.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 119.7,
        category: "domains",
        client_id: clientId,
        description: "Renovação de exemplo.com.br (3 anos)",
        expense_scope: "company",
        status: "paid",
      }),
    );
  });

  it("recusa um número de anos fora das opções", async () => {
    const formData = new FormData();
    formData.set("id", recordId);
    formData.set("expiresOn", "2027-03-10");
    formData.set("years", "40");

    await expect(renewDomain(formData)).rejects.toThrow("REDIRECT:/dominios?status=error");
    expect(lifecycleMocks.chain.update).not.toHaveBeenCalled();
  });
});
