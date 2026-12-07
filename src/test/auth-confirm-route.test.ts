import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const authMocks = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  verifyOtp: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({ auth: authMocks })),
}));

import { GET } from "@/app/auth/confirm/route";
import { isValidRecoveryProof, recoveryProofCookie } from "@/lib/auth/recovery-proof";

function request(parameters: string) {
  const url = `https://example.invalid/auth/confirm?${parameters}`;
  return { nextUrl: new URL(url), url } as never;
}

describe("auth confirmation route", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "server_test_value_for_recovery_proof");
    authMocks.exchangeCodeForSession.mockReset();
    authMocks.verifyOtp.mockReset();
    authMocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    authMocks.verifyOtp.mockResolvedValue({ error: null });
  });

  it("confirma o token hash usado pelos templates SSR personalizados", async () => {
    const response = await GET(request("token_hash=token-value&type=email&next=%2Fonboarding"));

    expect(authMocks.verifyOtp).toHaveBeenCalledWith({
      token_hash: "token-value",
      type: "email",
    });
    expect(authMocks.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "https://example.invalid/auth/continue?next=%2Fonboarding",
    );
  });

  it("troca o code usado pelo template padrão do projeto remoto", async () => {
    const response = await GET(request("code=pkce-code&next=%2Fdashboard"));

    expect(authMocks.exchangeCodeForSession).toHaveBeenCalledWith("pkce-code");
    expect(authMocks.verifyOtp).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "https://example.invalid/auth/continue?next=%2Fdashboard",
    );
  });

  it("aceita o token oficial de recuperação de senha", async () => {
    const response = await GET(
      request("token_hash=recovery-token&type=recovery&next=%2Fredefinir-senha"),
    );

    expect(authMocks.verifyOtp).toHaveBeenCalledWith({
      token_hash: "recovery-token",
      type: "recovery",
    });
    expect(response.headers.get("location")).toBe(
      "https://example.invalid/auth/continue?next=%2Fredefinir-senha",
    );
  });

  it("entrega a prova de recuperação só ao link de recuperação", async () => {
    authMocks.verifyOtp.mockResolvedValue({ data: { user: { id: "user-id" } }, error: null });
    const recovery = await GET(
      request("token_hash=recovery-token&type=recovery&next=%2Fredefinir-senha"),
    );
    const proof = recovery.cookies.get(recoveryProofCookie);
    expect(proof?.httpOnly).toBe(true);
    expect(isValidRecoveryProof(proof?.value, "user-id")).toBe(true);

    const login = await GET(request("token_hash=login-token&type=magiclink&next=%2Fdashboard"));
    expect(login.cookies.get(recoveryProofCookie)).toBeUndefined();

    authMocks.exchangeCodeForSession.mockResolvedValue({
      data: { session: { user: { id: "user-id" } } },
      error: null,
    });
    const codeRecovery = await GET(request("code=pkce-code&next=%2Fredefinir-senha"));
    expect(
      isValidRecoveryProof(codeRecovery.cookies.get(recoveryProofCookie)?.value, "user-id"),
    ).toBe(true);
    const codeLogin = await GET(request("code=pkce-code&next=%2Fdashboard"));
    expect(codeLogin.cookies.get(recoveryProofCookie)).toBeUndefined();
  });

  it("rejeita parâmetros inválidos sem trocar uma sessão", async () => {
    const response = await GET(request("type=email&next=https%3A%2F%2Fevil.example"));

    expect(authMocks.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(authMocks.verifyOtp).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe("https://example.invalid/auth/error");
  });

  it("não verifica token de um tipo que o link não aceita", async () => {
    const response = await GET(request("token_hash=token&type=invite&next=%2Fredefinir-senha"));

    expect(authMocks.verifyOtp).not.toHaveBeenCalled();
    expect(response.cookies.get(recoveryProofCookie)).toBeUndefined();
    expect(response.headers.get("location")).toBe("https://example.invalid/auth/error");
  });
});
