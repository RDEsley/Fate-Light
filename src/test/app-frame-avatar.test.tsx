import { render, screen } from "@testing-library/react";
import { vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/cobrancas",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/(auth)/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/app/(auth)/guest-actions", () => ({ leaveGuestMode: vi.fn() }));

import { AppFrame } from "@/app/_components/app-frame";

function renderFrame(avatarUrl?: string) {
  return render(
    <AppFrame
      attentionItems={[]}
      attentionTotal={0}
      avatarUrl={avatarUrl}
      description="Descrição"
      fullName="Pessoa Exemplo"
      title="Cobranças"
      workspaceName="Empresa"
    >
      <p>Conteúdo</p>
    </AppFrame>,
  );
}

describe("AppFrame: foto de perfil no topo", () => {
  it("mostra a foto em qualquer tela do sistema quando ela existe", () => {
    renderFrame("https://storage.example/avatar?token=abc");
    const trigger = screen.getByRole("button", { name: /abrir menu do perfil/i });
    expect(trigger.querySelector("img")).toHaveAttribute(
      "src",
      "https://storage.example/avatar?token=abc",
    );
  });

  it("volta às iniciais sem foto", () => {
    renderFrame();
    const trigger = screen.getByRole("button", { name: /abrir menu do perfil/i });
    expect(trigger.querySelector("img")).toBeNull();
    expect(trigger).toHaveTextContent("PE");
  });
});
