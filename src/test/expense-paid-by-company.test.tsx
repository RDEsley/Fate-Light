import { render, screen } from "@testing-library/react";

import { ExpenseScopeFields } from "@/app/despesas/expense-ownership-fields";

describe("ExpenseScopeFields: paga pela conta da empresa", () => {
  it("só oferece a opção para despesa pessoal", () => {
    const { rerender } = render(
      <ExpenseScopeFields defaultReimbursedBy="" defaultScope="company" />,
    );
    expect(screen.queryByRole("checkbox", { name: /paga pela conta da empresa/i })).toBeNull();

    rerender(
      <ExpenseScopeFields
        defaultPaidByCompany
        defaultReimbursedBy=""
        defaultScope="personal"
        key="personal"
      />,
    );
    const toggle = screen.getByRole("checkbox", { name: /paga pela conta da empresa/i });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAttribute("name", "paidByCompany");
  });
});
