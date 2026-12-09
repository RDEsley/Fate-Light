import { render, screen } from "@testing-library/react";

import { ExpenseScopeFields } from "@/app/despesas/expense-ownership-fields";

const toggle = () => screen.queryByRole("checkbox", { name: /saiu da conta da empresa/i });

describe("ExpenseScopeFields: saiu da conta da empresa (ADR-0037)", () => {
  it("não pergunta no custo da empresa, que sempre sai da conta dela", () => {
    render(<ExpenseScopeFields defaultReimbursedBy="" defaultScope="company" />);
    expect(toggle()).toBeNull();
  });

  it("pergunta em pessoal e repasse, ligada por padrão", () => {
    const { rerender } = render(
      <ExpenseScopeFields defaultReimbursedBy="" defaultScope="personal" />,
    );
    expect(toggle()).toBeChecked();
    expect(toggle()).toHaveAttribute("name", "paidByCompany");

    rerender(
      <ExpenseScopeFields defaultReimbursedBy="Ana" defaultScope="third_party" key="third" />,
    );
    expect(toggle()).toBeChecked();
  });

  it("mantém a escolha de pago por fora", () => {
    render(
      <ExpenseScopeFields
        defaultPaidByCompany={false}
        defaultReimbursedBy=""
        defaultScope="personal"
      />,
    );
    expect(toggle()).not.toBeChecked();
  });
});
