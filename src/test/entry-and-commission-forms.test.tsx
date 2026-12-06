import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

vi.mock("@/app/_actions/mvp", () => ({ createCharge: vi.fn() }));
vi.mock("@/app/_actions/client-services", () => ({
  applyServiceToClient: vi.fn(),
  editClientService: vi.fn(),
}));

import { ChargeForm } from "@/app/clientes/[clientId]/charge-form";
import { ServiceApplicationForm } from "@/app/clientes/[clientId]/service-application-form";

const clientId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("cobrança de entrada no serviço", () => {
  it("só pede valor e vencimento da entrada quando ligada", async () => {
    const user = userEvent.setup();
    render(<ServiceApplicationForm catalog={[]} clientId={clientId} />);

    expect(document.querySelector('[name="entryDueDate"]')).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: /Cobrar uma entrada/i }));
    expect(document.querySelector('[name="entryAmount"]')).not.toBeNull();
    // Data obrigatória de registro novo começa vazia.
    expect(document.querySelector('[name="entryDueDate"]')).toHaveValue("");
  });
});

describe("calculadora de comissão na cobrança avulsa", () => {
  it("calcula o percentual sobre qualquer valor, sem exigir limite", async () => {
    const user = userEvent.setup();
    render(<ChargeForm clientId={clientId} services={[]} />);

    await user.click(screen.getByRole("checkbox", { name: /comissão por percentual/i }));
    await user.type(screen.getByLabelText(/Valor de referência/), "1000000");
    await user.type(screen.getByLabelText(/^Percentual/), "5");
    // Sem limite, os dias do período não se aplicam e nem aparecem.
    expect(screen.queryByLabelText(/^Dias cobertos/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Usar R\$\s500,00/ }));

    expect(document.querySelector('input[name="companyRevenue"]')).toHaveValue("500.00");
    expect((document.querySelector('input[name="description"]') as HTMLInputElement).value).toMatch(
      /^Comissão de 5% sobre R\$\s10\.000,00$/,
    );
  });

  it("avisa quando não há excedente e não oferece valor", async () => {
    const user = userEvent.setup();
    render(<ChargeForm clientId={clientId} services={[]} />);

    await user.click(screen.getByRole("checkbox", { name: /comissão por percentual/i }));
    await user.type(screen.getByLabelText(/Valor de referência/), "2000000");
    await user.type(screen.getByLabelText(/Descontar um limite/), "3000000");
    await user.type(screen.getByLabelText(/^Percentual/), "2");

    expect(screen.getByText(/não há comissão a cobrar/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Usar/ })).not.toBeInTheDocument();
  });

  it("preenche a receita com a comissão calculada", async () => {
    const user = userEvent.setup();
    render(<ChargeForm clientId={clientId} services={[]} />);

    await user.click(screen.getByRole("checkbox", { name: /comissão por percentual/i }));
    await user.type(screen.getByLabelText(/Valor de referência/), "3500000");
    await user.type(screen.getByLabelText(/Descontar um limite/), "3000000");
    await user.type(screen.getByLabelText(/^Percentual/), "2");
    await user.click(screen.getByRole("button", { name: /^Usar/ }));

    expect(document.querySelector('input[name="companyRevenue"]')).toHaveValue("100.00");
  });

  it("abre a calculadora com os termos lembrados no cliente", async () => {
    const user = userEvent.setup();
    render(
      <ChargeForm
        clientId={clientId}
        savedCommission={{ rate: 2, threshold: 30000 }}
        services={[]}
      />,
    );

    await user.click(screen.getByRole("checkbox", { name: /comissão por percentual/i }));
    expect(document.querySelector('input[name="commissionThreshold"]')).toHaveValue("30000.00");
    expect(screen.getByRole("checkbox", { name: /Lembrar percentual e limite/ })).toBeChecked();
    await user.type(screen.getByLabelText(/Valor de referência/), "3500000");
    await user.click(screen.getByRole("button", { name: /^Usar/ }));

    expect(document.querySelector('input[name="companyRevenue"]')).toHaveValue("100.00");
  });

  it("pede os dias do mês quando há dias cobertos e não oferece valor", async () => {
    const user = userEvent.setup();
    render(<ChargeForm clientId={clientId} services={[]} />);

    await user.click(screen.getByRole("checkbox", { name: /comissão por percentual/i }));
    await user.type(screen.getByLabelText(/Valor de referência/), "4000000");
    await user.type(screen.getByLabelText(/Descontar um limite/), "3000000");
    await user.type(screen.getByLabelText(/^Percentual/), "2");
    await user.type(screen.getByLabelText(/^Dias cobertos/), "28");

    expect(screen.getByText(/Informe também os dias do mês/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Usar/ })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/^Dias do mês/), "31");
    expect(screen.getByRole("button", { name: /^Usar R\$\s258,06/ })).toBeInTheDocument();
  });

  it("avisa quando o cálculo muda depois de usar o valor", async () => {
    const user = userEvent.setup();
    render(<ChargeForm clientId={clientId} services={[]} />);

    await user.click(screen.getByRole("checkbox", { name: /comissão por percentual/i }));
    const base = screen.getByLabelText(/Valor de referência/);
    await user.type(base, "3500000");
    await user.type(screen.getByLabelText(/Descontar um limite/), "3000000");
    await user.type(screen.getByLabelText(/^Percentual/), "2");
    await user.click(screen.getByRole("button", { name: /^Usar/ }));
    expect(screen.queryByText(/diferente da comissão/)).not.toBeInTheDocument();

    await user.clear(base);
    await user.type(base, "4000000");
    expect(screen.getByText(/diferente da comissão/)).toBeInTheDocument();
    // Nada muda sozinho: a receita continua a que a pessoa aceitou.
    expect(document.querySelector('input[name="companyRevenue"]')).toHaveValue("100.00");
  });
});

describe("validação da entrada no navegador", () => {
  it("exige o valor da entrada quando ela está ligada", async () => {
    const user = userEvent.setup();
    render(<ServiceApplicationForm catalog={[]} clientId={clientId} />);
    await user.click(screen.getByRole("checkbox", { name: /Cobrar uma entrada/i }));
    expect(screen.getByLabelText(/Valor da entrada/)).toBeRequired();
  });
});
