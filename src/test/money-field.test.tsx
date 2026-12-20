import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { MoneyField } from "@/components/ui/money-field";
import {
  appendDigit,
  centsToCanonical,
  centsToDisplay,
  digitsToCents,
  parseMoneyInputToCents,
  persistedToCents,
  removeLastDigit,
} from "@/features/mvp/money";

describe("money helpers", () => {
  it("desloca centavos na digitação", () => {
    expect(digitsToCents("1")).toBe(1);
    expect(digitsToCents("12")).toBe(12);
    expect(digitsToCents("123")).toBe(123);
    expect(digitsToCents("1234")).toBe(1234);
    expect(centsToDisplay(1)).toBe("R$\u00a00,01");
    expect(centsToDisplay(1234)).toBe("R$\u00a012,34");
    expect(centsToDisplay(1222222)).toBe("R$\u00a012.222,22");
    expect(centsToCanonical(1234)).toBe("12.34");
  });

  it("faz backspace e append", () => {
    expect(appendDigit(12, "3")).toBe(123);
    expect(removeLastDigit(1234)).toBe(123);
    expect(removeLastDigit(1)).toBeNull();
    expect(removeLastDigit(null)).toBeNull();
  });

  it("interpreta colagem brasileira", () => {
    expect(parseMoneyInputToCents("1234,56")).toBe(123456);
    expect(parseMoneyInputToCents("1.234,56")).toBe(123456);
    expect(parseMoneyInputToCents("R$ 1.234,56")).toBe(123456);
    expect(parseMoneyInputToCents("")).toBeNull();
    // Grupos de três são milhar, como na importação: "1.500" não é um real e cinquenta.
    expect(parseMoneyInputToCents("1.500")).toBe(150000);
    expect(parseMoneyInputToCents("R$ 1.234.567")).toBe(123456700);
    expect(parseMoneyInputToCents("12.34")).toBe(1234);
  });

  it("mantém o sinal de valores negativos menores que um real", () => {
    expect(centsToCanonical(-50)).toBe("-0.50");
    expect(centsToCanonical(-1234)).toBe("-12.34");
  });

  it("reidrata valor persistido", () => {
    expect(persistedToCents("12.34")).toBe(1234);
    expect(persistedToCents(0)).toBe(0);
    expect(persistedToCents(null)).toBeNull();
    expect(persistedToCents("")).toBeNull();
  });

  it("preserva o sinal de valor persistido negativo, em texto ou número", () => {
    // O texto "-5.00" virava 500: o sinal era removido e nunca reaplicado.
    expect(persistedToCents("-5.00")).toBe(-500);
    expect(persistedToCents("-0.10")).toBe(-10);
    expect(persistedToCents(-5)).toBe(-500);
    expect(persistedToCents("-5.00")).toBe(persistedToCents(-5));
  });
});

describe("MoneyField", () => {
  it("digita, apaga e envia valor canônico no hidden", async () => {
    const user = userEvent.setup();
    render(
      <form>
        <MoneyField label="Valor" name="amount" />
      </form>,
    );

    const visible = screen.getByRole("textbox", { name: "Valor" });
    await user.click(visible);
    await user.keyboard("1234");

    expect(visible).toHaveValue("R$\u00a012,34");
    expect(document.querySelector('input[name="amount"]')).toHaveValue("12.34");

    await user.keyboard("{Backspace}");
    expect(visible).toHaveValue("R$\u00a01,23");
    expect(document.querySelector('input[name="amount"]')).toHaveValue("1.23");
  });

  it("aceita zero e permanece vazio quando opcional sem valor", () => {
    const { unmount } = render(
      <MoneyField defaultValue={0} label="Receita" name="companyRevenue" />,
    );
    expect(screen.getByRole("textbox", { name: "Receita" })).toHaveValue("R$\u00a00,00");
    expect(document.querySelector('input[name="companyRevenue"]')).toHaveValue("0.00");
    unmount();

    render(<MoneyField label="Opcional" name="priorRevenue" optional />);
    expect(screen.getByRole("textbox", { name: "Opcional" })).toHaveValue("");
    expect(document.querySelector('input[name="priorRevenue"]')).toHaveValue("");
  });

  it("cola valor formatado", async () => {
    const user = userEvent.setup();
    render(<MoneyField label="Despesa" name="amount" />);
    const visible = screen.getByRole("textbox", { name: "Despesa" });
    await user.click(visible);
    await user.paste("R$ 1.234,56");
    expect(visible).toHaveValue("R$\u00a01.234,56");
    expect(document.querySelector('input[name="amount"]')).toHaveValue("1234.56");
  });

  it("digita e apaga pelo teclado de celular, que não informa a tecla", () => {
    render(<MoneyField label="Valor" name="amount" />);
    const visible = screen.getByRole<HTMLInputElement>("textbox", { name: "Valor" });
    const hidden = document.querySelector('input[name="amount"]');
    const edit = (value: string, inputType: string, data: string | null) =>
      fireEvent.input(visible, { data, inputType, target: { value } });

    for (const digit of "1500") edit(`${visible.value}${digit}`, "insertText", digit);
    expect(hidden).toHaveValue("15.00");

    edit(visible.value.slice(0, -1), "deleteContentBackward", null);
    expect(hidden).toHaveValue("1.50");
    for (let press = 0; press < 3; press += 1) {
      edit(visible.value.slice(0, -1), "deleteContentBackward", null);
    }
    expect(visible).toHaveValue("");

    // Sugestão da área de transferência do teclado chega como um texto só.
    edit("1.234,56", "insertText", "1.234,56");
    expect(hidden).toHaveValue("1234.56");
  });

  it("digitar com o valor selecionado substitui em vez de somar dígitos", async () => {
    const user = userEvent.setup();
    render(<MoneyField defaultValue="1500.00" label="Valor" name="amount" />);
    const visible = screen.getByRole<HTMLInputElement>("textbox", { name: "Valor" });
    const hidden = document.querySelector('input[name="amount"]');

    await user.tripleClick(visible);
    await user.keyboard("2000");
    expect(hidden).toHaveValue("20.00");

    await user.tripleClick(visible);
    await user.keyboard("{Backspace}");
    expect(hidden).toHaveValue("");
  });

  it("colar troca o valor atual em vez de juntar os dois", async () => {
    const user = userEvent.setup();
    render(<MoneyField defaultValue="10.00" label="Valor" name="amount" />);
    const hidden = document.querySelector('input[name="amount"]');
    await user.click(screen.getByRole("textbox", { name: "Valor" }));

    await user.paste("1.500,00");
    expect(hidden).toHaveValue("1500.00");
    await user.paste("sem número");
    expect(hidden).toHaveValue("1500.00");
  });
});
