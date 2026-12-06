import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const workspaceId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const clientId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const contractId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const alertId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const mocks = vi.hoisted(() => ({
  calls: [] as { op: string; payload?: unknown; table: string }[],
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
  results: new Map<string, unknown>(),
}));

/** PostgREST falso: registra cada escrita e devolve o resultado configurado por tabela/op. */
function fakeFrom(table: string) {
  let op = "select";
  const builder: Record<string, unknown> = {};
  const record = (name: string, payload?: unknown) => {
    op = name;
    mocks.calls.push({ op: name, payload, table });
    return builder;
  };
  builder.insert = (payload: unknown) => record("insert", payload);
  builder.update = (payload: unknown) => record("update", payload);
  for (const method of ["eq", "is", "select", "order", "limit"]) builder[method] = () => builder;
  const result = () => mocks.results.get(`${table}:${op}`) ?? { data: null, error: null };
  builder.single = async () => result();
  builder.maybeSingle = async () => result();
  builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
  return builder;
}

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: vi.fn(async () => ({
    supabase: { from: fakeFrom, storage: { from: vi.fn() } },
    workspaceId,
    workspaceTimezone: "America/Sao_Paulo",
  })),
}));

import { createClientContract } from "@/app/clientes/[clientId]/contract-actions";
import {
  contractReminder,
  contractStatus,
  parseClientContractForm,
} from "@/features/clients/contracts";
import { initialActionState } from "@/lib/forms/action-state";

function contractForm(values: Record<string, string>) {
  const formData = new FormData();
  formData.set("clientId", clientId);
  for (const [field, value] of Object.entries(values)) formData.set(field, value);
  return formData;
}

describe("contratos do cliente", () => {
  beforeEach(() => {
    mocks.calls.length = 0;
    mocks.results.clear();
    mocks.redirect.mockReset();
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
  });

  it("lê o formulário com fim, prazo e multa opcionais", () => {
    const parsed = parseClientContractForm(
      contractForm({ autoRenews: "on", startsOn: "2026-01-10", title: " Gestão " }),
    );
    expect(parsed).toEqual({
      data: {
        auto_renews: true,
        ends_on: null,
        minimum_term: null,
        notes: null,
        starts_on: "2026-01-10",
        termination_fee: null,
        title: "Gestão",
      },
      success: true,
    });
  });

  it("recusa fim antes do início", () => {
    const parsed = parseClientContractForm(
      contractForm({ endsOn: "2025-12-31", startsOn: "2026-01-10" }),
    );
    expect(parsed.success).toBe(false);
  });

  it("lembra 30 dias antes do fim, ou hoje quando o fim já está perto", () => {
    const contract = { auto_renews: false, ends_on: "2026-12-31", title: "Contrato" };
    expect(contractReminder(contract, "Padaria", "2026-06-01").due_on).toBe("2026-12-01");
    expect(contractReminder(contract, "Padaria", "2026-12-20").due_on).toBe("2026-12-20");
    expect(
      contractReminder({ ...contract, auto_renews: true }, "Padaria", "2026-06-01").title,
    ).toBe("Contrato de Padaria: renova em 31/12/2026");
  });

  it("classifica a vigência para o card", () => {
    expect(contractStatus(null, "2026-06-01")).toBe("open");
    expect(contractStatus("2026-05-31", "2026-06-01")).toBe("ended");
    expect(contractStatus("2026-06-20", "2026-06-01")).toBe("ending");
    expect(contractStatus("2026-09-01", "2026-06-01")).toBe("active");
  });

  it("cria o contrato no workspace da sessão e liga o lembrete do fim", async () => {
    mocks.results.set("clients:select", { data: { id: clientId, name: "Padaria" }, error: null });
    mocks.results.set("client_contracts:insert", { data: { id: contractId }, error: null });
    mocks.results.set("manual_alerts:insert", { data: { id: alertId }, error: null });
    mocks.results.set("client_contracts:update", { data: null, error: null });

    await expect(
      createClientContract(
        initialActionState,
        contractForm({ endsOn: "2099-12-31", startsOn: "2026-01-10", title: "Gestão" }),
      ),
    ).rejects.toThrow(`REDIRECT:/clientes/${clientId}?status=contract-created#contratos`);

    const writes = mocks.calls.filter((call) => call.op !== "select");
    expect(writes[0]).toMatchObject({
      op: "insert",
      payload: { client_id: clientId, title: "Gestão", workspace_id: workspaceId },
      table: "client_contracts",
    });
    expect(writes[1]).toMatchObject({
      op: "insert",
      payload: { client_id: clientId, due_on: "2099-12-01", workspace_id: workspaceId },
      table: "manual_alerts",
    });
    expect(writes[2]).toMatchObject({
      op: "update",
      payload: { reminder_alert_id: alertId },
      table: "client_contracts",
    });
  });

  it("recusa anexo que não é PDF nem imagem sem gravar nada", async () => {
    const formData = contractForm({ startsOn: "2026-01-10", title: "Gestão" });
    formData.set(
      "document",
      new File(["MZ"], "contrato.exe", { type: "application/x-msdownload" }),
    );

    const state = await createClientContract(initialActionState, formData);

    expect(state.fieldErrors?.document).toBe("Escolha um anexo em PDF, JPEG, PNG ou WebP.");
    expect(mocks.calls).toHaveLength(0);
  });
});
