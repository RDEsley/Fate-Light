import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

vi.mock("@/app/alertas/actions", () => ({
  createManualAlert: vi.fn(),
  updateManualAlert: vi.fn(),
}));

import { ManualAlertForm, validateManualAlert } from "@/app/alertas/manual-alert-form";

describe("manual alert form", () => {
  it("recusa título só com espaços antes de enviar, sem perder o formulário", () => {
    const form = new FormData();
    form.set("title", "   ");
    form.set("notes", "x".repeat(1001));
    expect(validateManualAlert(form)).toEqual({
      notes: expect.any(String),
      title: expect.any(String),
    });
    form.set("title", "Ligar");
    form.set("notes", "");
    expect(validateManualAlert(form)).toEqual({});
  });

  const dueOn = () => document.querySelector<HTMLInputElement>('input[name="dueOn"]');

  it("começa sem data e com prioridade de atenção", () => {
    render(<ManualAlertForm today="2026-10-08" />);

    expect(dueOn()).toHaveValue("");
    expect(screen.getByRole("radio", { name: "Atenção" })).toBeChecked();
    expect(screen.getByLabelText("O que lembrar")).toBeRequired();
  });

  it("preenche a data pelo atalho escolhido e marca qual está valendo", () => {
    render(<ManualAlertForm today="2026-10-08" />);

    fireEvent.click(screen.getByRole("button", { name: "Em 7 dias" }));
    expect(dueOn()).toHaveValue("2026-10-15");
    expect(screen.getByRole("button", { name: "Em 7 dias" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: "Amanhã" }));
    expect(dueOn()).toHaveValue("2026-10-09");
    expect(screen.getByRole("button", { name: "Em 7 dias" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("guarda cliente e repetição em um bloco recolhido, sem repetir por padrão", () => {
    render(
      <ManualAlertForm
        clients={[
          { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: "Padaria", status: "active" },
        ]}
        today="2026-10-08"
      />,
    );

    const more = screen.getByText("Personalizar lembrete").closest("details");
    expect(more).not.toHaveAttribute("open");
    expect(document.querySelector<HTMLInputElement>('input[name="recurrence"]')).toHaveValue(
      "none",
    );
    expect(screen.getByRole("combobox", { name: /^cliente/i })).not.toBeRequired();
  });

  it("abre o bloco de personalização com o cliente pré-escolhido", () => {
    render(
      <ManualAlertForm
        clients={[
          { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: "Padaria", status: "active" },
        ]}
        defaultClientId="cccccccc-cccc-4ccc-8ccc-cccccccccccc"
        today="2026-10-08"
      />,
    );

    expect(screen.getByText("Personalizar lembrete").closest("details")).toHaveAttribute("open");
    expect(document.querySelector<HTMLInputElement>('input[name="clientId"]')).toHaveValue(
      "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    );
  });

  it("não mostra o campo de cliente enquanto não há clientes cadastrados", () => {
    render(<ManualAlertForm today="2026-10-08" />);

    expect(screen.queryByRole("combobox", { name: /^cliente/i })).not.toBeInTheDocument();
    expect(document.querySelector('input[name="recurrence"]')).toBeInTheDocument();
  });
});
