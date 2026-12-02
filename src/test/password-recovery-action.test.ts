import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const cookieJar = vi.hoisted(() => new Map<string, string>());

const mocks = vi.hoisted(() => ({
  getClaims: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
  resetPasswordForEmail: vi.fn(),
  signOut: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    delete: (name: string) => cookieJar.delete(name),
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) } : undefined),
  })),
}));
vi.mock("@/lib/auth/account-gate", () => ({ getAccountDestination: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({ auth: mocks })),
}));

import { requestPasswordRecovery, updateRecoveredPassword } from "@/app/(auth)/actions";
import {
  createRecoveryProof,
  hasRecentRecoveryLogin,
  isValidRecoveryProof,
  recoveryProofCookie,
} from "@/lib/auth/recovery-proof";

function resetForm() {
  const form = new FormData();
  form.set("password", "Senha-Nova-2026!");
  form.set("confirmPassword", "Senha-Nova-2026!");
  return form;
}

describe("password recovery actions", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "server_test_value_for_recovery_proof");
    cookieJar.clear();
    mocks.resetPasswordForEmail.mockReset().mockResolvedValue({ error: null });
    mocks.updateUser.mockReset().mockResolvedValue({ error: null });
    mocks.getClaims.mockReset().mockResolvedValue({ data: { claims: { sub: "user-id" } } });
    mocks.signOut.mockReset().mockResolvedValue({ error: null });
  });

  it("solicita o fluxo oficial sem revelar se a conta existe", async () => {
    const form = new FormData();
    form.set("email", "pessoa@example.test");
    form.set("website", "");

    await expect(requestPasswordRecovery(form)).rejects.toThrow(
      "REDIRECT:/esqueci-senha?status=sent",
    );
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith("pessoa@example.test", {
      captchaToken: undefined,
      redirectTo: "https://example.invalid/auth/confirm?next=%2Fredefinir-senha",
    });
  });

  it("atualiza a senha somente com sessão de recuperação válida", async () => {
    cookieJar.set(recoveryProofCookie, createRecoveryProof("user-id") ?? "");

    await expect(updateRecoveredPassword(resetForm())).rejects.toThrow(
      "REDIRECT:/login?status=password-updated",
    );
    expect(mocks.updateUser).toHaveBeenCalledWith({ password: "Senha-Nova-2026!" });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    // A prova vale uma vez.
    expect(cookieJar.has(recoveryProofCookie)).toBe(false);
  });

  it("recusa trocar a senha de uma sessão comum, sem link de recuperação", async () => {
    await expect(updateRecoveredPassword(resetForm())).rejects.toThrow(
      "REDIRECT:/redefinir-senha?status=expired",
    );
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("recusa a prova de outro usuário, adulterada ou vencida", async () => {
    const proof = createRecoveryProof("outro-usuario") ?? "";
    cookieJar.set(recoveryProofCookie, proof);
    await expect(updateRecoveredPassword(resetForm())).rejects.toThrow(
      "REDIRECT:/redefinir-senha?status=expired",
    );

    const own = createRecoveryProof("user-id", 0) ?? "";
    expect(isValidRecoveryProof(own, "user-id", 0)).toBe(true);
    expect(isValidRecoveryProof(own, "user-id", 16 * 60 * 1000)).toBe(false);
    expect(isValidRecoveryProof(`${own}x`, "user-id", 0)).toBe(false);
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("aceita a sessão recém-aberta por link de recuperação, mesmo sem o cookie", async () => {
    const now = Math.floor(Date.now() / 1000);
    mocks.getClaims.mockResolvedValue({
      data: { claims: { amr: [{ method: "recovery", timestamp: now - 60 }], sub: "user-id" } },
    });
    await expect(updateRecoveredPassword(resetForm())).rejects.toThrow(
      "REDIRECT:/login?status=password-updated",
    );

    mocks.getClaims.mockResolvedValue({
      data: {
        claims: { amr: [{ method: "password", timestamp: now - 60 }], sub: "user-id" },
      },
    });
    await expect(updateRecoveredPassword(resetForm())).rejects.toThrow(
      "REDIRECT:/redefinir-senha?status=expired",
    );
    expect(hasRecentRecoveryLogin([{ method: "recovery", timestamp: now - 3600 }])).toBe(false);
    expect(hasRecentRecoveryLogin([{ method: "otp", timestamp: now - 60 }])).toBe(true);
  });

  it("não emite prova sem a chave secreta do servidor", () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect(createRecoveryProof("user-id")).toBeNull();
    expect(isValidRecoveryProof("user-id.1.x", "user-id")).toBe(false);
  });

  it("rejeita senhas divergentes antes de chamar o provedor", async () => {
    const form = new FormData();
    form.set("password", "Senha-Nova-2026!");
    form.set("confirmPassword", "Outra-Senha-2026!");

    await expect(updateRecoveredPassword(form)).rejects.toThrow(
      "REDIRECT:/redefinir-senha?status=invalid",
    );
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
});
