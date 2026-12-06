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

  it("calcula a comissão por percentual e envia só o resultado como extra", async () => {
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
    await user.click(within(dialog).getByText("Recebeu um valor a mais?"));
    const percentMode = within(dialog).getByRole("button", { name: "Percentual sobre um valor" });
    await user.click(percentMode);
    expect(percentMode).toHaveAttribute("aria-pressed", "true");

    await user.type(within(dialog).getByLabelText(/Valor de referência/), "1000000");
    await user.type(within(dialog).getByLabelText(/^Percentual/), "5");

    expect(within(dialog).getByRole("status")).toHaveTextContent("R$ 500,00");
    expect(dialog.querySelector('input[name="extraAmount"]')).toHaveValue("500.00");
    expect(
      (within(dialog).getByLabelText(/Descrição do valor adicional/) as HTMLInputElement).value,
    ).toMatch(/^Comissão de 5% sobre R\$\s10\.000,00$/);
  });
});

describe("SettleChargeButton: ciclo de cortesia", () => {
  it("confirma com um clique, sem diálogo de pagamento, como cortesia", () => {
    const { container } = render(
      <SettleChargeButton
        amountLabel="Cortesia"
        chargeId="11111111-1111-4111-8111-111111111111"
        courtesy
        description="Gestão de redes"
        returnTo="/cobrancas"
      />,
    );

    const button = screen.getByRole("button", {
      name: "Confirmar ciclo sem cobrança: Gestão de redes",
    });
    expect(button).toHaveTextContent("Confirmar");
    expect(button).toHaveAttribute("type", "submit");
    expect(screen.queryByRole("button", { name: /Receber/ })).toBeNull();
    expect(container.querySelector('input[name="paymentMethod"]')).toHaveValue("Cortesia");
  });
});
