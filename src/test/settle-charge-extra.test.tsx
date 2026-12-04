import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

vi.mock("@/app/_actions/mvp", () => ({ markChargePaid: vi.fn() }));

import { SettleChargeButton } from "@/app/cobrancas/settle-charge-button";

describe("SettleChargeButton: valor adicional", () => {
  it("o extra é opcional, recolhido e só pede natureza e descrição com valor", async () => {
    const user = userEvent.setup();
    render(
      <SettleChargeButton
        amountLabel="R$ 1.000,00"
        chargeId="11111111-1111-4111-8111-111111111111"
        description="Gestão mensal"
        returnTo="/cobrancas"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Receber Gestão mensal" }));
    const dialog = screen.getByRole("dialog");
    const disclosure = within(dialog).getByText("Recebeu um valor a mais?").closest("details")!;
    expect(disclosure).not.toHaveAttribute("open");
    // Sem valor: a natureza vai como receita própria e não há campo de descrição.
    expect(dialog.querySelector('input[name="extraNature"]')).toHaveValue("revenue");
    expect(dialog.querySelector('[name="extraDescription"]')).toBeNull();

    await user.click(within(dialog).getByText("Recebeu um valor a mais?"));
    await user.type(within(dialog).getByLabelText(/Valor adicional/), "25000");

    expect(within(dialog).getByText("O valor adicional é")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Descrição do valor adicional/)).toBeInTheDocument();
    expect(within(dialog).getByRole("note")).toHaveTextContent(/O valor da cobrança não muda/);
  });
});
