import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  remove: vi.fn(),
  revalidatePath: vi.fn(),
  storageFrom: vi.fn(),
  upload: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: async () => ({
    supabase: { storage: { from: mocks.storageFrom } },
    userId: "user-1",
    workspaceId: "workspace-1",
  }),
}));

import { removeAvatar, uploadAvatar } from "@/app/perfil/avatar-actions";
import { inspectAvatar, maxAvatarBytes } from "@/features/profile/avatar";
import { initialActionState } from "@/lib/forms/action-state";

const pngBytes = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];

function avatarForm(file: File) {
  const formData = new FormData();
  formData.set("avatar", file);
  return formData;
}

describe("inspectAvatar", () => {
  it("aceita PNG com assinatura real", async () => {
    const file = new File([new Uint8Array(pngBytes)], "foto.png", { type: "image/png" });
    await expect(inspectAvatar(file)).resolves.toEqual({ ok: true });
  });

  it("recusa arquivo disfarçado de imagem", async () => {
    const file = new File(["<svg></svg>"], "foto.png", { type: "image/png" });
    await expect(inspectAvatar(file)).resolves.toEqual({ code: "type", ok: false });
  });

  it("recusa tipo fora da lista e arquivo grande", async () => {
    const pdf = new File(["%PDF-1"], "foto.pdf", { type: "application/pdf" });
    await expect(inspectAvatar(pdf)).resolves.toEqual({ code: "type", ok: false });
    const big = new File([new Uint8Array(maxAvatarBytes + 1)], "foto.png", { type: "image/png" });
    await expect(inspectAvatar(big)).resolves.toEqual({ code: "size", ok: false });
  });
});

describe("ações da foto de perfil", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.storageFrom.mockReturnValue({ remove: mocks.remove, upload: mocks.upload });
    mocks.upload.mockResolvedValue({ data: {}, error: null });
    mocks.remove.mockResolvedValue({ data: [], error: null });
  });

  it("grava no caminho do próprio usuário, substituindo a foto anterior", async () => {
    const file = new File([new Uint8Array(pngBytes)], "Minha Foto.png", { type: "image/png" });
    const state = await uploadAvatar(initialActionState, avatarForm(file));

    expect(state.status).toBe("success");
    expect(mocks.storageFrom).toHaveBeenCalledWith("profile-avatars");
    expect(mocks.upload).toHaveBeenCalledWith(
      "user-1/avatar",
      expect.any(Buffer),
      expect.objectContaining({ contentType: "image/png", upsert: true }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/perfil");
  });

  it("aponta o erro no campo e não envia arquivo inválido", async () => {
    const file = new File(["texto"], "foto.jpg", { type: "image/jpeg" });
    const state = await uploadAvatar(initialActionState, avatarForm(file));

    expect(state.status).toBe("error");
    expect(state.fieldErrors?.avatar).toMatch(/JPG, PNG ou WebP/);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("informa falha do Storage, como no modo visitante", async () => {
    mocks.upload.mockResolvedValue({ data: null, error: new Error("read-only") });
    const file = new File([new Uint8Array(pngBytes)], "foto.png", { type: "image/png" });
    const state = await uploadAvatar(initialActionState, avatarForm(file));

    expect(state).toMatchObject({ status: "error" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("remove somente a foto do próprio usuário", async () => {
    const state = await removeAvatar();

    expect(state.status).toBe("success");
    expect(mocks.remove).toHaveBeenCalledWith(["user-1/avatar"]);
  });
});
