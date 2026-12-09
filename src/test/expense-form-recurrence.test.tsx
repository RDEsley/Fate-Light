import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

vi.mock("@/app/_actions/mvp", () => ({
  createExpense: vi.fn(),
}));

import { ExpenseForm } from "@/app/despesas/expense-form";

describe("ExpenseForm: recorrência", () => {
  it("mostra a opção de repetir apenas para despesa fixa", async () => {
    const user = userEvent.setup();
    render(<ExpenseForm categoryOptions={[{ label: "Outros", value: "other" }]} clients={[]} />);

    expect(screen.getByText("Repetir esta despesa")).toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: /Tipo/ }));
    await user.click(screen.getByRole("option", { name: /Variável/ }));

    expect(screen.queryByText("Repetir esta despesa")).not.toBeInTheDocument();
  });

  it("ao ligar a repetição, oferece a frequência, inclusive anual", async () => {
    const user = userEvent.setup();
    render(<ExpenseForm categoryOptions={[{ label: "Outros", value: "other" }]} clients={[]} />);

    expect(screen.queryByRole("combobox", { name: /Com que frequência/ })).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: /Repetir esta despesa/ }));
    await user.click(screen.getByRole("combobox", { name: /Com que frequência/ }));
    await user.click(screen.getByRole("option", { name: "Todo ano" }));

    expect(screen.getByRole("combobox", { name: /Com que frequência/ })).toHaveTextContent(
      "Todo ano",
    );
  });
});
