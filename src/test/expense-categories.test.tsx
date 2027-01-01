import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

const archiveMock = vi.hoisted(() => vi.fn());
vi.mock("@/app/_actions/mvp", () => ({ archiveExpenseCategory: archiveMock }));

import { ExpenseCategoryField } from "@/app/despesas/expense-category-field";
import {
  buildExpenseCategoryOptions,
  expenseCategoryLabel,
  normalizeExpenseCategory,
} from "@/features/mvp/expense-categories";
import { expenseEditSchema } from "@/features/mvp/schemas";

describe("categorias de despesa (ADR-0034)", () => {
  it("converte o rótulo padrão no código e sobe a primeira letra do nome novo", () => {
    expect(normalizeExpenseCategory("hospedagem")).toBe("hosting");
    expect(normalizeExpenseCategory("Dominios")).toBe("domains");
    expect(normalizeExpenseCategory("other")).toBe("other");
    expect(normalizeExpenseCategory("  contabilidade   mensal ")).toBe("Contabilidade mensal");
    expect(normalizeExpenseCategory("hosting2")).toBe("Hosting2");
    expect(expenseCategoryLabel("hosting")).toBe("Hospedagem");
    expect(expenseCategoryLabel("Coworking")).toBe("Coworking");
  });

  it("lista as padrão, depois as próprias em ordem e Outros por último", () => {
    const options = buildExpenseCategoryOptions([
      { id: "2", name: "Viagens" },
      { id: "1", name: "Coworking" },
    ]);
    expect(options.slice(-3).map((option) => option.label)).toEqual([
      "Coworking",
      "Viagens",
      "Outros",
    ]);
    expect(options.find((option) => option.label === "Coworking")?.id).toBe("1");
    expect(options.find((option) => option.value === "hosting")?.id).toBeUndefined();
  });

  it("valida o nome próprio no servidor", () => {
    const base = {
      amount: "10",
      clientEntityId: "",
      clientId: "",
      description: "Teste",
      dueDate: "2026-06-10",
      enableRecurrence: false,
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      notes: "",
    };
    expect(expenseEditSchema.parse({ ...base, category: "viagens" }).category).toBe("Viagens");
    expect(expenseEditSchema.safeParse({ ...base, category: "" }).success).toBe(false);
    expect(expenseEditSchema.safeParse({ ...base, category: "x" }).success).toBe(false);
    expect(expenseEditSchema.safeParse({ ...base, category: "_interno" }).success).toBe(false);
    expect(expenseEditSchema.safeParse({ ...base, category: "a".repeat(61) }).success).toBe(false);
  });

  it("deixa digitar uma categoria nova e oferece criá-la", () => {
    render(<ExpenseCategoryField options={buildExpenseCategoryOptions()} />);
    const input = screen.getByLabelText("Categoria");
    expect(input).toHaveValue("Outros");

    fireEvent.change(input, { target: { value: "coworking" } });
    expect(input).toHaveValue("Coworking");
    fireEvent.click(screen.getByRole("button", { name: "Criar “Coworking”" }));
    expect(input).toHaveValue("Coworking");
    expect(input).toHaveAttribute("name", "category");
  });

  it("só as categorias criadas pelo usuário têm o x de remover", async () => {
    archiveMock.mockResolvedValue({ ok: true });
    render(
      <ExpenseCategoryField
        defaultValue="Coworking"
        options={buildExpenseCategoryOptions([{ id: "cat-1", name: "Coworking" }])}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Lista de categorias" }));

    expect(screen.queryByRole("button", { name: "Remover “Hospedagem” da lista" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remover “Coworking” da lista" }));

    await waitFor(() => expect(archiveMock).toHaveBeenCalledWith("cat-1"));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Remover “Coworking” da lista" })).toBeNull(),
    );
    expect(screen.getByLabelText("Categoria")).toHaveValue("");
  });

  it("mostra a categoria criada assim que a página manda a lista nova", () => {
    const { rerender } = render(<ExpenseCategoryField options={buildExpenseCategoryOptions()} />);
    rerender(
      <ExpenseCategoryField
        options={buildExpenseCategoryOptions([{ id: "cat-2", name: "Viagens" }])}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Lista de categorias" }));
    expect(screen.getByRole("button", { name: "Viagens" })).toBeInTheDocument();
  });
});
