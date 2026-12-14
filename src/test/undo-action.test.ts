import { vi } from "vitest";

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/workspace-context", () => ({ requireWorkspaceContext: mocks.context }));

import { undoChange } from "@/app/_actions/undo";

const workspaceId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

/** Cadeia do PostgREST que anota cada filtro e devolve `result` no fim. */
function chain(result: { data: unknown; error: unknown }) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["update", "eq", "not", "select"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.maybeSingle = async () => result;
  return { builder, calls };
}

describe("desfazer pelo aviso", () => {
  beforeEach(() => vi.clearAllMocks());

  it("devolve o cliente arquivado ao status de antes, só no workspace da sessão", async () => {
    const { builder, calls } = chain({ data: { id }, error: null });
    const from = vi.fn(() => builder);
    mocks.context.mockResolvedValue({ guest: false, supabase: { from }, workspaceId });

    await expect(undoChange(`client.${id}.budget`)).resolves.toEqual({
      href: `/clientes/${id}`,
      ok: true,
    });
    expect(from).toHaveBeenCalledWith("clients");
    expect(calls).toContainEqual(["update", { archived_at: null, commercial_status: "budget" }]);
    expect(calls).toContainEqual(["eq", "workspace_id", workspaceId]);
    // Só desfaz se ainda estiver arquivado: não sobrescreve uma mudança feita depois.
    expect(calls).toContainEqual(["not", "archived_at", "is", null]);
  });

  it("volta o relatório enviado para revisado, só se ainda estiver enviado", async () => {
    const { builder, calls } = chain({ data: { client_id: id }, error: null });
    const from = vi.fn(() => builder);
    mocks.context.mockResolvedValue({ guest: false, supabase: { from }, workspaceId });

    await expect(undoChange(`report.${id}`)).resolves.toEqual({ ok: true });
    expect(from).toHaveBeenCalledWith("client_reports");
    expect(calls).toContainEqual(["update", { sent_on: null, status: "reviewed" }]);
    expect(calls).toContainEqual(["eq", "workspace_id", workspaceId]);
    expect(calls).toContainEqual(["eq", "status", "sent"]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/alertas");
  });

  it("recusa token inválido, modo visitante e registro que já mudou", async () => {
    await expect(undoChange("charge.123")).resolves.toMatchObject({ ok: false });

    mocks.context.mockResolvedValueOnce({ guest: true, supabase: {}, workspaceId });
    await expect(undoChange(`domain.${id}`)).resolves.toMatchObject({ ok: false });

    const { builder } = chain({ data: null, error: null });
    mocks.context.mockResolvedValueOnce({
      guest: false,
      supabase: { from: () => builder },
      workspaceId,
    });
    await expect(undoChange(`domain.${id}`)).resolves.toMatchObject({ ok: false });
  });
});
