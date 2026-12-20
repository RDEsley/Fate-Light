import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

vi.mock("@/app/clientes/actions", () => ({
  restoreClient: vi.fn(async () => {}),
  setClientStatus: vi.fn(async () => {}),
}));

import { setClientStatus } from "@/app/clientes/actions";
import { ClientSummaryCard } from "@/app/clientes/client-summary-card";

const clientId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const baseProps = {
  activeServices: 2,
  clientId,
  earned: 1500,
  email: "contato@example.test",
  entityCount: 1,
  expiringDomains: 1,
  links: [],
  name: "Padaria do João",
  notes: "Prefere Pix",
  overdueAmount: 1350,
  overdueCharges: 1,
  partnership: {
    text: "Parceria há 1 ano e 2 meses",
    title: "Parceria desde 15/01/2025, data do primeiro pagamento",
  },
  phone: "(11) 98888-7777",
  showingArchived: false,
  status: "active",
  tradeName: "João Alimentos",
  website: "padaria.example",
};

describe("ClientSummaryCard", () => {
  it("expõe link esticado para a ficha e atalhos sem aninhar âncoras", () => {
    const { container } = render(<ClientSummaryCard {...baseProps} />);

    const stretch = container.querySelector(".client-summary-card__stretch");
    expect(stretch).toHaveAttribute("href", `/clientes/${clientId}`);
    expect(stretch).toHaveAttribute("aria-label", "Abrir cliente Padaria do João");

    expect(screen.getByRole("link", { name: /Serviços: 2 ativos/i })).toHaveAttribute(
      "href",
      `/clientes/${clientId}#servicos`,
    );
    expect(screen.getByRole("link", { name: /empresa/i })).toHaveAttribute(
      "href",
      `/clientes/${clientId}#empresas`,
    );
    // Leva às vencidas, não a todas as pendentes, e diz quanto está em atraso.
    const overdue = screen.getByRole("link", { name: /vencida/i });
    expect(overdue).toHaveAttribute("href", `/cobrancas?clientId=${clientId}&state=overdue`);
    expect(overdue).toHaveTextContent(/1 vencida · R\$\s1\.350,00/);
    expect(screen.getByRole("link", { name: /domínio/i })).toHaveAttribute(
      "href",
      `/dominios?clientId=${clientId}&state=expiring`,
    );
    expect(screen.getByRole("link", { name: /Já recebido/i })).toHaveAttribute(
      "href",
      `/cobrancas?clientId=${clientId}&state=paid`,
    );
    expect(screen.getByRole("link", { name: /Novo serviço/i })).toHaveAttribute(
      "href",
      `/clientes/${clientId}?action=new-service#servicos`,
    );

    expect(container.querySelector("a a")).toBeNull();
  });

  it("usa ícones de e-mail e telefone semanticamente corretos", () => {
    const { container } = render(<ClientSummaryCard {...baseProps} />);
    expect(container.querySelector('[data-icon="mail"]')).toBeInTheDocument();
    expect(container.querySelector('[data-icon="phone"]')).toBeInTheDocument();
    expect(container.querySelector('[data-icon="bell"]')).not.toBeInTheDocument();
    expect(
      container.querySelector('.client-card-contact [data-icon="user"]'),
    ).not.toBeInTheDocument();
  });

  it("mostra dois contatos e guarda o resto em Mais, para o card não crescer", async () => {
    const user = userEvent.setup();
    render(
      <ClientSummaryCard
        {...baseProps}
        links={[
          { label: "Loja", url: "loja.example" },
          { label: "Painel", url: "painel.example/cliente" },
        ]}
      />,
    );
    expect(screen.getByRole("link", { name: /98888-7777/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /contato@example.test/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Loja/ })).not.toBeInTheDocument();
    // A observação continua sinalizada sem ocupar a vaga de um contato.
    expect(screen.getByRole("link", { name: /Tem observações/ })).toBeInTheDocument();

    const more = screen.getByRole("button", { name: /Mais 3 contato/ });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await user.click(more);
    expect(screen.getByRole("link", { name: /Loja/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /padaria.example/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mostrar menos" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("permite alterar status pelo selo sem sair da lista", async () => {
    const user = userEvent.setup();
    render(<ClientSummaryCard {...baseProps} />);

    await user.click(screen.getByRole("button", { name: /Situação comercial: Ativo/i }));
    await user.click(screen.getByRole("menuitem", { name: "Inativo" }));

    expect(setClientStatus).toHaveBeenCalledTimes(1);
    const submitted = vi.mocked(setClientStatus).mock.calls[0][0] as FormData;
    expect(submitted.get("clientStatus")).toBe("inactive");
    expect(submitted.get("clientId")).toBe(clientId);
    expect(submitted.get("returnTo")).toBe("/clientes");
  });

  it("mostra o atraso em destaque ou, sem atraso, que o cliente está em dia", () => {
    const { rerender } = render(<ClientSummaryCard {...baseProps} />);
    expect(screen.getByRole("link", { name: /em atraso/ })).toHaveTextContent(/em atraso/);
    expect(screen.queryByText("Em dia com os pagamentos")).toBeNull();

    rerender(<ClientSummaryCard {...baseProps} overdueAmount={0} overdueCharges={0} />);
    expect(screen.getByText("Em dia com os pagamentos")).toBeInTheDocument();

    // Cliente novo, sem serviço nem pagamento: "em dia" não diria nada.
    rerender(
      <ClientSummaryCard
        {...baseProps}
        activeServices={0}
        overdueAmount={0}
        overdueCharges={0}
        partnership={null}
      />,
    );
    expect(screen.queryByText("Em dia com os pagamentos")).toBeNull();
    expect(screen.getByText("Sem pagamento")).toBeInTheDocument();
  });

  it("rotula os números do card", () => {
    render(<ClientSummaryCard {...baseProps} />);
    expect(screen.getByText("Recebido")).toBeInTheDocument();
    expect(screen.getByText("Serviços")).toBeInTheDocument();
    expect(screen.getByText("Cliente há")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Parceria há 1 ano/ })).toHaveTextContent(
      "1 ano e 2 meses",
    );
  });

  it("mostra o responsável abaixo do nome da empresa, com a razão social de reserva", () => {
    const { rerender } = render(<ClientSummaryCard {...baseProps} responsibleName="Ana Exemplo" />);
    expect(screen.getByTitle("Responsável: Ana Exemplo")).toHaveTextContent("Ana Exemplo");
    expect(screen.queryByText("João Alimentos")).toBeNull();

    rerender(<ClientSummaryCard {...baseProps} responsibleName={null} />);
    expect(screen.getByText("João Alimentos")).toBeInTheDocument();
  });
});
