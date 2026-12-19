import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/perfil" }));

import { SettingsTabs } from "@/app/_components/settings-tabs";
import { ProfileSections } from "@/app/perfil/profile-sections";

const sections = [
  { content: <input aria-label="Nome" />, id: "dados" },
  { content: <p>Fale com a equipe</p>, id: "suporte" },
];

function renderProfile() {
  render(
    <>
      <SettingsTabs />
      <ProfileSections sections={sections} />
    </>,
  );
}

describe("seções do perfil", () => {
  beforeEach(() => window.history.replaceState(null, "", "/perfil"));

  it("mostra uma seção por vez e guarda o que foi digitado", () => {
    renderProfile();
    expect(screen.queryByText("Fale com a equipe")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana" } });

    fireEvent.click(screen.getByRole("link", { name: /Suporte/ }));
    expect(window.location.hash).toBe("#suporte");
    expect(screen.getByText("Fale com a equipe")).toBeVisible();
    expect(screen.getByLabelText("Nome")).not.toBeVisible();
    expect(screen.getByRole("link", { name: /Suporte/ })).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("link", { name: /Meu perfil/ }));
    expect(screen.getByLabelText("Nome")).toBeVisible();
    expect(screen.getByLabelText("Nome")).toHaveValue("Ana");
  });

  it("abre direto na seção da âncora e cai na primeira quando ela não existe", () => {
    window.history.replaceState(null, "", "/perfil#suporte");
    renderProfile();
    expect(screen.getByText("Fale com a equipe")).toBeVisible();

    act(() => {
      window.history.replaceState(null, "", "/perfil#nada");
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(screen.getByLabelText("Nome")).toBeVisible();
  });
});
