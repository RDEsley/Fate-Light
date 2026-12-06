import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const workspaceId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const clientId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const contactId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const mocks = vi.hoisted(() => ({
  filters: [] as [string, string, unknown][],
  from: vi.fn(),
  insert: vi.fn(),
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
  update: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: vi.fn(async () => ({ supabase: { from: mocks.from }, workspaceId })),
}));

import {
  archiveClientContact,
  createClientContact,
  updateClientContact,
} from "@/app/clientes/[clientId]/contact-actions";
import {
  contactChannelMessage,
  parseClientContactForm,
  whatsappHref,
} from "@/features/clients/contacts";
import { initialActionState } from "@/lib/forms/action-state";

function contactForm(values: Record<string, string>) {
  const formData = new FormData();
  formData.set("clientId", clientId);
  for (const [field, value] of Object.entries(values)) formData.set(field, value);
  return formData;
}

/** Encadeamento do update: guarda cada filtro para conferir o escopo da escrita. */
function updateChain(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  for (const method of ["eq", "is"]) {
    chain[method] = vi.fn((column: string, value: unknown) => {
      mocks.filters.push([method, column, value]);
      return chain;
    });
  }
  chain.select = vi.fn(() => chain);
  chain.single = vi.fn(async () => result);
  return chain;
}

describe("contatos adicionais do cliente", () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => (typeof mock === "function" ? mock.mockReset() : null));
    mocks.filters.length = 0;
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
  });

  it("guarda o rótulo em role e normaliza o e-mail", () => {
    const parsed = parseClientContactForm(
      contactForm({ email: " Fin@Loja.Example ", label: "Financeiro", name: " Carla ", phone: "" }),
    );
    expect(parsed).toEqual({
      data: { email: "fin@loja.example", name: "Carla", phone: null, role: "Financeiro" },
      success: true,
    });
  });

  it("recusa rótulo fora da lista", () => {
    const parsed = parseClientContactForm(
      contactForm({ label: "Qualquer", name: "Carla", phone: "11999990000" }),
    );
    expect(parsed.success).toBe(false);
  });

  it("aponta no campo de telefone o contato sem telefone e sem e-mail", async () => {
    const state = await createClientContact(
      initialActionState,
      contactForm({ email: "", label: "WhatsApp", name: "Carla", phone: "" }),
    );
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.phone).toBe(contactChannelMessage);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("cria o contato no workspace da sessão", async () => {
    mocks.insert.mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ insert: mocks.insert });

    await expect(
      createClientContact(
        initialActionState,
        contactForm({ label: "WhatsApp", name: "Carla", phone: "(11) 99999-0000" }),
      ),
    ).rejects.toThrow(`REDIRECT:/clientes/${clientId}?status=contact-created#contatos`);
    expect(mocks.from).toHaveBeenCalledWith("client_contacts");
    expect(mocks.insert).toHaveBeenCalledWith({
      client_id: clientId,
      email: null,
      name: "Carla",
      phone: "(11) 99999-0000",
      role: "WhatsApp",
      workspace_id: workspaceId,
    });
  });

  it("edita só contato ativo do mesmo cliente e workspace", async () => {
    const chain = updateChain({ data: { id: contactId }, error: null });
    mocks.update.mockReturnValue(chain);
    mocks.from.mockReturnValue({ update: mocks.update });

    await expect(
      updateClientContact(
        initialActionState,
        contactForm({ contactId, email: "a@b.example", label: "Comercial", name: "Carla" }),
      ),
    ).rejects.toThrow("status=contact-updated");
    expect(mocks.filters).toEqual([
      ["eq", "id", contactId],
      ["eq", "client_id", clientId],
      ["eq", "workspace_id", workspaceId],
      ["is", "archived_at", null],
    ]);
  });

  it("arquiva em vez de apagar e avisa quando nada foi alterado", async () => {
    mocks.update.mockReturnValue(updateChain({ data: null, error: null }));
    mocks.from.mockReturnValue({ update: mocks.update });

    await expect(archiveClientContact(contactForm({ contactId }))).rejects.toThrow(
      "status=contact-error",
    );
    expect(mocks.update).toHaveBeenCalledWith({ archived_at: expect.any(String) });
  });

  it("abre o WhatsApp com DDI 55 quando o número vem só com DDD", () => {
    expect(whatsappHref("(11) 98888-1011")).toBe("https://wa.me/5511988881011");
    expect(whatsappHref("+55 11 98888-1011")).toBe("https://wa.me/5511988881011");
  });
});
