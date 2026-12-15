import { vi } from "vitest";

const clientActionMocks = vi.hoisted(() => ({
  duplicates: vi.fn(async () => [] as unknown[]),
  eq: vi.fn(),
  from: vi.fn(),
  insert: vi.fn(),
  is: vi.fn(),
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
  rpc: vi.fn(),
  select: vi.fn(),
  single: vi.fn(),
  update: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: clientActionMocks.revalidatePath }));
vi.mock("@/features/clients/duplicates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/clients/duplicates")>()),
  findPossibleDuplicates: clientActionMocks.duplicates,
}));
vi.mock("next/navigation", () => ({
  redirect: clientActionMocks.redirect,
}));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: vi.fn(async () => ({
    supabase: { from: clientActionMocks.from, rpc: clientActionMocks.rpc },
    workspaceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  })),
}));

import { archiveClient, createClient, deleteClient, setClientStatus } from "@/app/clientes/actions";
import { initialActionState } from "@/lib/forms/action-state";

function validClientForm() {
  const formData = new FormData();
  const values = {
    companyName: "Empresa Segura",
    email: "cliente@example.test",
    name: "Cliente Seguro",
    notes: "",
    phone: "81999999999",
    status: "active",
  };
  Object.entries(values).forEach(([key, value]) => formData.set(key, value));
  formData.set("workspaceId", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
  return formData;
}

/** Primeira leitura de `clients`: o status de antes da mudança. */
function mockStatusBefore(status: string) {
  const before = { data: { commercial_status: status }, error: null };
  clientActionMocks.from.mockReturnValueOnce({
    select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => before }) }) }),
  });
}

describe("client actions", () => {
  beforeEach(() => {
    Object.values(clientActionMocks).forEach((mock) => mock.mockReset());
    clientActionMocks.duplicates.mockResolvedValue([]);
    clientActionMocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
    clientActionMocks.from.mockReturnValue({
      insert: clientActionMocks.insert,
      update: clientActionMocks.update,
    });
    clientActionMocks.insert.mockReturnValue({ select: clientActionMocks.select });
    clientActionMocks.update.mockReturnValue({ eq: clientActionMocks.eq });
    clientActionMocks.eq
      .mockReturnValueOnce({ eq: clientActionMocks.eq })
      .mockReturnValueOnce({ is: clientActionMocks.is });
    clientActionMocks.is.mockReturnValue({ select: clientActionMocks.select });
    clientActionMocks.select.mockReturnValue({ single: clientActionMocks.single });
    clientActionMocks.single.mockResolvedValue({ data: { id: "client-id" }, error: null });
    clientActionMocks.rpc.mockResolvedValue({ data: "deleted", error: null });
  });

  it("deriva o workspace do contexto e ignora workspace forjado no formulário", async () => {
    await expect(createClient(initialActionState, validClientForm())).rejects.toThrow(
      "REDIRECT:/clientes/client-id?status=created",
    );

    expect(clientActionMocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Cliente Seguro",
        workspace_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      }),
    );
    expect(clientActionMocks.insert).not.toHaveBeenCalledWith(
      expect.objectContaining({ workspace_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }),
    );
  });

  it("revalida cobranças e histórico ao gravar o total já recebido", async () => {
    clientActionMocks.insert
      .mockReturnValueOnce({ select: clientActionMocks.select })
      .mockReturnValueOnce(Promise.resolve({ error: null }));
    const formData = validClientForm();
    formData.set("priorRevenue", "24000");
    formData.set("priorRevenueDate", "2026-01-31");

    await expect(createClient(initialActionState, formData)).rejects.toThrow(
      "REDIRECT:/clientes/client-id?status=created",
    );

    const revalidated = clientActionMocks.revalidatePath.mock.calls.map(([path]) => path);
    expect(revalidated).toEqual(expect.arrayContaining(["/cobrancas", "/historico"]));
  });

  it("avisa quando o total já recebido não pôde ser gravado", async () => {
    clientActionMocks.insert
      .mockReturnValueOnce({ select: clientActionMocks.select })
      .mockReturnValueOnce(Promise.resolve({ error: { message: "insert denied" } }));
    const formData = validClientForm();
    formData.set("priorRevenue", "24000");
    formData.set("priorRevenueDate", "2026-01-31");

    // O cliente já foi gravado, então engolir a falha fazia o valor sumir sem aviso.
    await expect(createClient(initialActionState, formData)).rejects.toThrow(
      "REDIRECT:/clientes/client-id?status=prior-revenue-error",
    );
  });

  it("cria o lembrete da observação em Alertas, ligado ao cliente", async () => {
    clientActionMocks.insert
      .mockReturnValueOnce({ select: clientActionMocks.select })
      .mockReturnValueOnce(Promise.resolve({ error: null }));
    const formData = validClientForm();
    formData.set("notes", "Aguardando contrato assinado");
    formData.set("notesReminderOn", "2099-01-15");

    await expect(createClient(initialActionState, formData)).rejects.toThrow(
      "REDIRECT:/clientes/client-id?status=created-with-reminder",
    );
    expect(clientActionMocks.from).toHaveBeenCalledWith("manual_alerts");
    expect(clientActionMocks.insert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        client_id: "client-id",
        due_on: "2099-01-15",
        notes: "Aguardando contrato assinado",
        title: "Rever observação: Cliente Seguro",
        workspace_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      }),
    );
  });

  it("recusa lembrete sem observação e no passado, sem gravar o cliente", async () => {
    const withoutNotes = validClientForm();
    withoutNotes.set("notesReminderOn", "2099-01-15");
    const missing = await createClient(initialActionState, withoutNotes);
    expect(missing.fieldErrors?.notesReminderOn).toBe(
      "Escreva a observação de atenção para criar o lembrete.",
    );

    const past = validClientForm();
    past.set("notes", "Atrasa com frequência");
    past.set("notesReminderOn", "2000-01-01");
    const pastState = await createClient(initialActionState, past);
    expect(pastState.fieldErrors?.notesReminderOn).toBe(
      "O lembrete precisa ser para hoje ou uma data futura.",
    );
    expect(clientActionMocks.insert).not.toHaveBeenCalled();
  });

  it("avisa na ficha quando o lembrete da observação não foi criado", async () => {
    clientActionMocks.insert
      .mockReturnValueOnce({ select: clientActionMocks.select })
      .mockReturnValueOnce(Promise.resolve({ error: { message: "insert denied" } }));
    const formData = validClientForm();
    formData.set("notes", "Aguardando contrato assinado");
    formData.set("notesReminderOn", "2099-01-15");

    await expect(createClient(initialActionState, formData)).rejects.toThrow(
      "REDIRECT:/clientes/client-id?status=notes-reminder-error",
    );
  });

  it("cria as empresas e marcas informadas junto com o cliente", async () => {
    clientActionMocks.insert
      .mockReturnValueOnce({ select: clientActionMocks.select })
      .mockReturnValueOnce(Promise.resolve({ error: null }));
    const formData = validClientForm();
    formData.append("entityName", "Padaria do Bairro");
    formData.append("entityType", "brand");

    await expect(createClient(initialActionState, formData)).rejects.toThrow(
      "REDIRECT:/clientes/client-id?status=created",
    );

    expect(clientActionMocks.from).toHaveBeenCalledWith("client_entities");
    expect(clientActionMocks.insert).toHaveBeenLastCalledWith([
      {
        client_id: "client-id",
        display_name: "Padaria do Bairro",
        entity_type: "brand",
        workspace_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      },
    ]);
  });

  it("avisa na ficha quando as empresas não puderam ser salvas", async () => {
    clientActionMocks.insert
      .mockReturnValueOnce({ select: clientActionMocks.select })
      .mockReturnValueOnce(Promise.resolve({ error: { message: "insert denied" } }));
    const formData = validClientForm();
    formData.append("entityName", "Padaria do Bairro");
    formData.append("entityType", "company");

    // O cliente já existe: recusar o formulário aqui criaria um segundo no reenvio.
    await expect(createClient(initialActionState, formData)).rejects.toThrow(
      "REDIRECT:/clientes/client-id?status=entities-error",
    );
  });

  it("não cria o cliente com empresa sem nome ou link pela metade", async () => {
    const withEntity = validClientForm();
    withEntity.append("entityName", "P");
    withEntity.append("entityType", "company");
    const entityResult = await createClient(initialActionState, withEntity);
    expect(entityResult.fieldErrors).toHaveProperty(["entityName:0"]);

    const withLink = validClientForm();
    withLink.append("linkLabel", "Painel");
    withLink.append("linkUrl", "");
    const linkResult = await createClient(initialActionState, withLink);
    expect(linkResult.fieldErrors).toHaveProperty(["linkUrl:0"]);

    expect(clientActionMocks.insert).not.toHaveBeenCalled();
    expect(clientActionMocks.redirect).not.toHaveBeenCalled();
  });

  it("não cria o cliente quando a receita anterior não tem data", async () => {
    const formData = validClientForm();
    formData.set("priorRevenue", "24000");

    const result = await createClient(initialActionState, formData);

    expect(result.status).toBe("error");
    expect(result.fieldErrors).toHaveProperty("priorRevenueDate");
    expect(clientActionMocks.insert).not.toHaveBeenCalled();
    expect(clientActionMocks.redirect).not.toHaveBeenCalled();
  });

  it("não cria o cliente quando a receita anterior está no futuro", async () => {
    const formData = validClientForm();
    formData.set("priorRevenue", "24000");
    formData.set("priorRevenueDate", "2999-01-01");

    const result = await createClient(initialActionState, formData);

    expect(result.status).toBe("error");
    expect(result.fieldErrors).toHaveProperty("priorRevenueDate");
    expect(clientActionMocks.insert).not.toHaveBeenCalled();
  });

  it("inativa por update limitado ao workspace, com Desfazer para o status de antes", async () => {
    const formData = new FormData();
    formData.set("clientId", "cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    formData.set("clientStatus", "inactive");
    mockStatusBefore("active");

    await expect(setClientStatus(formData)).rejects.toThrow(
      "REDIRECT:/clientes/cccccccc-cccc-4ccc-8ccc-cccccccccccc?undo=client-status.cccccccc-cccc-4ccc-8ccc-cccccccccccc.active&status=status-updated",
    );

    expect(clientActionMocks.update).toHaveBeenCalledWith({ commercial_status: "inactive" });
    expect(clientActionMocks.eq).toHaveBeenCalledWith(
      "workspace_id",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
  });

  it("volta para a lista quando returnTo aponta para /clientes", async () => {
    const formData = new FormData();
    formData.set("clientId", "cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    formData.set("clientStatus", "budget");
    formData.set("returnTo", "/clientes");
    mockStatusBefore("active");

    await expect(setClientStatus(formData)).rejects.toThrow(
      "REDIRECT:/clientes?status=status-updated",
    );
  });

  it("arquiva preservando o histórico em vez de excluir", async () => {
    const formData = new FormData();
    formData.set("clientId", "cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    const before = { data: { commercial_status: "active" }, error: null };
    clientActionMocks.from.mockReturnValueOnce({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => before }) }) }),
    });

    // O aviso leva o status de antes para o "Desfazer" devolver o cliente como estava.
    await expect(archiveClient(formData)).rejects.toThrow(
      "REDIRECT:/clientes?state=archived&undo=client.cccccccc-cccc-4ccc-8ccc-cccccccccccc.active&status=archived",
    );

    const [payload] = clientActionMocks.update.mock.calls.at(-1) as [
      { archived_at: string; commercial_status: string },
    ];
    expect(payload.commercial_status).toBe("archived");
    expect(payload.archived_at).toEqual(expect.any(String));
  });

  it("recusa situação comercial fora do contrato", async () => {
    const formData = new FormData();
    formData.set("clientId", "cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    formData.set("clientStatus", "forjado");

    await expect(setClientStatus(formData)).rejects.toThrow("REDIRECT:/clientes?status=error");
    expect(clientActionMocks.update).not.toHaveBeenCalled();
  });

  it("exclui pelo contrato transacional do banco", async () => {
    const formData = new FormData();
    formData.set("clientId", "cccccccc-cccc-4ccc-8ccc-cccccccccccc");

    await expect(deleteClient(formData)).rejects.toThrow("REDIRECT:/clientes?status=deleted");
    expect(clientActionMocks.rpc).toHaveBeenCalledWith("delete_client_record", {
      p_client_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    });
  });

  it("avisa sobre cadastro parecido antes de criar e cria depois da confirmação", async () => {
    const match = { clientId: "client-old", label: "Cliente Seguro", reasons: ["mesmo e-mail"] };
    clientActionMocks.duplicates.mockResolvedValueOnce([match]);
    const warned = await createClient(initialActionState, validClientForm());
    expect(warned).toMatchObject({ duplicates: [match], status: "error" });
    expect(clientActionMocks.insert).not.toHaveBeenCalled();

    const confirmed = validClientForm();
    confirmed.set("allowDuplicate", "on");
    clientActionMocks.duplicates.mockClear();
    await expect(createClient(initialActionState, confirmed)).rejects.toThrow("REDIRECT:");
    expect(clientActionMocks.duplicates).not.toHaveBeenCalled();
    expect(clientActionMocks.insert).toHaveBeenCalled();
  });
});
