import { render, screen } from "@testing-library/react";
import { vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/cobrancas",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/(auth)/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/app/(auth)/guest-actions", () => ({ leaveGuestMode: vi.fn() }));

import { AppFrame } from "@/app/_components/app-frame";

function renderFrame(assistant?: boolean) {
  render(
    <AppFrame
      assistant={assistant}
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

describe("AppFrame: assistente", () => {
  it("só oferece o botão quando o assistente pode responder", () => {
    renderFrame();
    expect(screen.queryByRole("button", { name: "Abrir assistente" })).toBeNull();
  });

  it("mostra o botão quando disponível", () => {
    renderFrame(true);
    expect(screen.getByRole("button", { name: "Abrir assistente" })).toBeVisible();
  });
});
