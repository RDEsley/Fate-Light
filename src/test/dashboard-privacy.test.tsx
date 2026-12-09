import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  FinancialPrivacyToggle,
  financialPrivacyHiddenClass,
  financialPrivacyStorageKey,
} from "@/app/_components/financial-privacy";

const root = () => document.documentElement;

describe("FinancialPrivacyToggle", () => {
  beforeEach(() => {
    window.localStorage.clear();
    root().classList.remove(financialPrivacyHiddenClass);
  });

  it("esconde os valores do sistema inteiro sem removê-los da acessibilidade", async () => {
    const user = userEvent.setup();
    render(
      <>
        <FinancialPrivacyToggle />
        <span data-financial-value>R$ 1.000,00</span>
      </>,
    );

    await user.click(await screen.findByRole("button", { name: "Esconder valores" }));
    expect(root()).toHaveClass(financialPrivacyHiddenClass);
    expect(screen.getByText("R$ 1.000,00")).toBeInTheDocument();
    expect(window.localStorage.getItem(financialPrivacyStorageKey)).toBe("on");

    await user.click(screen.getByRole("button", { name: "Mostrar valores" }));
    expect(root()).not.toHaveClass(financialPrivacyHiddenClass);
    expect(window.localStorage.getItem(financialPrivacyStorageKey)).toBe("off");
  });

  it("restaura a preferência salva e acompanha outra aba", async () => {
    window.localStorage.setItem(financialPrivacyStorageKey, "on");
    render(<FinancialPrivacyToggle />);

    await waitFor(() => expect(root()).toHaveClass(financialPrivacyHiddenClass));
    expect(await screen.findByRole("button", { name: "Mostrar valores" })).toBeVisible();

    window.localStorage.setItem(financialPrivacyStorageKey, "off");
    window.dispatchEvent(new StorageEvent("storage", { key: financialPrivacyStorageKey }));
    await waitFor(() => expect(root()).not.toHaveClass(financialPrivacyHiddenClass));
  });
});
