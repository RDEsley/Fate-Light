import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { SearchClearField } from "@/components/ui/search-clear-field";
import { SearchInput } from "@/components/ui/search-input";

describe("SearchInput", () => {
  it("nasce somente leitura para gerenciador de senha não preencher a busca", () => {
    render(<SearchInput aria-label="Buscar" name="q" />);
    const input = screen.getByRole("searchbox", { name: "Buscar" });
    expect(input).toHaveAttribute("readonly");
    expect(input).toHaveAttribute("autocomplete", "off");
    expect(input).toHaveAttribute("data-lpignore", "true");
    expect(input).toHaveAttribute("data-form-type", "other");
  });

  it("libera no primeiro foco e aceita @ para buscar por e-mail", async () => {
    const user = userEvent.setup();
    render(<SearchInput aria-label="Buscar" name="q" />);
    const input = screen.getByRole("searchbox", { name: "Buscar" });
    await user.click(input);
    expect(input).not.toHaveAttribute("readonly");
    await user.type(input, "ana@example.test");
    expect(input).toHaveValue("ana@example.test");
  });

  it("libera também pelo teclado", () => {
    render(<SearchInput aria-label="Buscar" name="q" />);
    const input = screen.getByRole("searchbox", { name: "Buscar" });
    fireEvent.focus(input);
    expect(input).not.toHaveAttribute("readonly");
  });

  it("o campo das listagens usa a mesma proteção", () => {
    render(<SearchClearField aria-label="Buscar clientes" placeholder="Buscar" />);
    expect(screen.getByRole("searchbox", { name: "Buscar clientes" })).toHaveAttribute("readonly");
  });
});
