import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

const undoChange = vi.hoisted(() => vi.fn());
vi.mock("@/app/_actions/undo", () => ({ undoChange }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { clearToasts } from "@/components/ui/toast-store";
import { StatusToast, Toaster } from "@/components/ui/toaster";

describe("aviso do resultado de uma ação redirecionada", () => {
  beforeEach(() => clearToasts());
  afterEach(() => {
    act(() => clearToasts());
    window.history.replaceState(null, "", "/");
  });

  it("mostra o aviso e tira o resultado da URL, preservando o resto", () => {
    window.history.replaceState(null, "", "/clientes/abc?status=service-created&entity=1#servicos");

    render(
      <>
        <Toaster />
        <StatusToast message="Serviço aplicado e cobrança criada." tone="success" />
      </>,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Serviço aplicado e cobrança criada.");
    // Recarregar ou voltar no histórico não pode repetir o aviso de uma ação já concluída.
    expect(window.location.search).toBe("?entity=1");
    expect(window.location.hash).toBe("#servicos");
    expect(window.location.pathname).toBe("/clientes/abc");
  });

  it("fica calado quando a URL não traz resultado", () => {
    window.history.replaceState(null, "", "/clientes/abc");

    render(
      <>
        <Toaster />
        <StatusToast message="Cliente atualizado." tone="success" />
      </>,
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("oferece desfazer a ação reversível e confirma quando deu certo", async () => {
    const token = "client.cccccccc-cccc-4ccc-8ccc-cccccccccccc.active";
    undoChange.mockResolvedValue({
      href: "/clientes/cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      ok: true,
    });
    window.history.replaceState(null, "", `/clientes?state=archived&undo=${token}&status=archived`);

    render(
      <>
        <Toaster />
        <StatusToast message="Cliente arquivado." tone="success" />
      </>,
    );

    // O token sai da URL junto com o resultado: recarregar não oferece desfazer de novo.
    expect(window.location.search).toBe("?state=archived");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Desfazer" })));

    expect(undoChange).toHaveBeenCalledWith(token);
    expect(screen.getByRole("status")).toHaveTextContent("Alteração desfeita.");
    expect(screen.getByRole("link", { name: "Abrir" })).toHaveAttribute(
      "href",
      "/clientes/cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    );
  });

  it("avisa quando não deu para desfazer", async () => {
    undoChange.mockResolvedValue({ message: "O registro mudou.", ok: false });
    window.history.replaceState(
      null,
      "",
      "/dominios?undo=domain.dddddddd-dddd-4ddd-8ddd-dddddddddddd&status=x",
    );

    render(
      <>
        <Toaster />
        <StatusToast message="Domínio fora do radar." tone="success" />
      </>,
    );
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Desfazer" })));

    expect(screen.getByRole("alert")).toHaveTextContent("O registro mudou.");
  });

  it("não oferece desfazer em aviso de erro", () => {
    window.history.replaceState(
      null,
      "",
      "/dominios?undo=domain.dddddddd-dddd-4ddd-8ddd-dddddddddddd&status=x",
    );

    render(
      <>
        <Toaster />
        <StatusToast message="Não deu." tone="error" />
      </>,
    );

    expect(screen.queryByRole("button", { name: "Desfazer" })).not.toBeInTheDocument();
  });
});
