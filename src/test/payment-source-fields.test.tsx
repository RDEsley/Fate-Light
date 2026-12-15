import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { PaymentSourceFields } from "@/app/despesas/payment-source-fields";

describe("PaymentSourceFields", () => {
  it("começa na conta da empresa sem campos extras", () => {
    render(<PaymentSourceFields amountCents={300_000} paidByCompany />);
    expect(screen.getByRole("radio", { name: "Conta da empresa" })).toBeChecked();
    expect(screen.queryByLabelText(/Quanto saiu da conta da empresa/)).toBeNull();
    expect(screen.queryByRole("radio", { name: "Empréstimo" })).toBeNull();
  });

  it("despesa marcada como não paga pela empresa começa em Por fora", () => {
    render(<PaymentSourceFields amountCents={300_000} paidByCompany={false} />);
    expect(screen.getByRole("radio", { name: "Por fora" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Dinheiro pessoal" })).toBeChecked();
  });

  it("dividido pede a parte da empresa e, no empréstimo, quem emprestou", async () => {
    const user = userEvent.setup();
    const { container } = render(<PaymentSourceFields amountCents={300_000} paidByCompany />);
    await user.click(screen.getByRole("radio", { name: "Dividido" }));
    const company = screen.getByLabelText(/Quanto saiu da conta da empresa/);
    await user.type(company, "250000");
    expect(container.querySelector('input[name="companyAmount"]')).toHaveValue("2500.00");
    expect(screen.getByText(/R\$\s500,00 saem por fora/)).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Empréstimo" }));
    expect(screen.getByLabelText(/Emprestado por/)).toBeInTheDocument();
  });
});
