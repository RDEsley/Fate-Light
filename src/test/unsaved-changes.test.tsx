import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import { clearToasts, readToasts } from "@/components/ui/toast-store";
import { UnsavedChangesBar } from "@/components/ui/unsaved-changes";

function Harness({ onDiscard = vi.fn() }: { onDiscard?: () => void }) {
  return (
    <>
      <form>
        <label>
          Rodapé
          <input defaultValue="Mensagem automática." name="messageFooter" />
        </label>
        <UnsavedChangesBar onDiscard={onDiscard} />
      </form>
      <a href="/cobrancas">Cobranças</a>
    </>
  );
}

describe("barra de alterações não salvas", () => {
  afterEach(() => act(() => clearToasts()));

  it("só aparece quando o formulário difere do salvo e some ao voltar ao valor", async () => {
    render(<Harness />);
    const field = screen.getByLabelText("Rodapé");
    // O ponto de partida é marcado no quadro seguinte à montagem.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(screen.queryByRole("region")).toBeNull();

    fireEvent.input(field, { target: { value: "Enviado pelo financeiro." } });
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "Alterações não salvas" })).toBeInTheDocument(),
    );

    fireEvent.input(field, { target: { value: "Mensagem automática." } });
    await waitFor(() => expect(screen.queryByRole("region")).toBeNull());
  });

  it("fica presa à tela, fora da página, e ainda salva o formulário", async () => {
    render(<Harness />);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    fireEvent.input(screen.getByLabelText("Rodapé"), { target: { value: "Outro texto." } });

    const bar = await screen.findByRole("region", { name: "Alterações não salvas" });
    // Dentro de um ancestral com transform o position: fixed seguia a página.
    expect(bar.parentElement).toBe(document.body);
    const form = document.querySelector("form")!;
    expect(form.id).not.toBe("");
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toHaveAttribute(
      "form",
      form.id,
    );
  });

  it("descarta pelo botão e segura a saída por link enquanto houver mudança", async () => {
    const onDiscard = vi.fn();
    render(<Harness onDiscard={onDiscard} />);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    fireEvent.input(screen.getByLabelText("Rodapé"), { target: { value: "Outro rodapé" } });
    await screen.findByRole("region", { name: "Alterações não salvas" });

    const click = new MouseEvent("click", { bubbles: true, button: 0, cancelable: true });
    screen.getByRole("link", { name: "Cobranças" }).dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(readToasts()[0]?.title).toBe("Alterações não salvas");

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });
});
