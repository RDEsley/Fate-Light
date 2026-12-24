import { render, screen } from "@testing-library/react";
import { vi } from "vitest";

const route = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/(auth)/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/app/(auth)/guest-actions", () => ({ leaveGuestMode: vi.fn() }));

import { AppFrame } from "@/app/_components/app-frame";

function renderAt(pathname: string) {
  route.pathname = pathname;
  render(
    <AppFrame
      attentionItems={[]}
      attentionTotal={0}
      description="Descrição"
      fullName="Pessoa Exemplo"
      title="Tela"
      workspaceName="Empresa"
    >
      <p>Conteúdo</p>
    </AppFrame>,
  );
}

describe("AppFrame: tutorial de primeiros passos", () => {
  beforeEach(() => window.localStorage.clear());

  it("abre na visão geral", async () => {
    renderAt("/dashboard");
    expect(await screen.findByRole("dialog", { name: "Tudo começa aqui" })).toBeVisible();
  });

  it("não cobre outra tela aberta por link direto", async () => {
    renderAt("/cobrancas");
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByRole("dialog", { name: "Tudo começa aqui" })).toBeNull();
  });
});
