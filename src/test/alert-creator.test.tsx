import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

vi.mock("@/app/_actions/mvp", () => ({ createExpense: vi.fn() }));
vi.mock("@/app/alertas/actions", () => ({
  createManualAlert: vi.fn(),
  updateManualAlert: vi.fn(),
}));

import { AlertCreator } from "@/app/alertas/alert-creator";

const clientId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const props = {
  categoryOptions: [{ label: "Outros", value: "other" }],
  clients: [{ id: clientId, name: "Padaria", status: "active" }],
  entities: [],
  today: "2026-12-03",
};

describe("AlertCreator", () => {
  it("não leva cobrança para cliente que não aceita cobrança", () => {
    render(
      <AlertCreator
        {...props}
        clients={[{ id: clientId, name: "Padaria", status: "inactive" }]}
        defaultClientId={clientId}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cobrança" }));
    expect(screen.queryByRole("link", { name: /continuar na ficha/i })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/nenhum cliente aceita/i);
  });

  it("começa no lembrete e troca para o formulário de despesa comum", () => {
    render(<AlertCreator {...props} />);
    expect(screen.getByRole("button", { name: "Só um lembrete" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByLabelText("O que lembrar")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Despesa" }));
    expect(screen.queryByLabelText("O que lembrar")).toBeNull();
    expect(screen.getByRole("button", { name: "Criar despesa" })).toBeInTheDocument();
  });

  it("leva a cobrança para a ficha do cliente com o formulário aberto", () => {
    render(<AlertCreator {...props} defaultClientId={clientId} />);
    fireEvent.click(screen.getByRole("button", { name: "Cobrança" }));
    expect(screen.getByRole("link", { name: /continuar na ficha/i })).toHaveAttribute(
      "href",
      `/clientes/${clientId}?action=new-charge#nova-cobranca-avulsa`,
    );
  });
});
