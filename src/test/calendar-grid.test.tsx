import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { calendarWeeks } from "@/components/ui/calendar-grid";
import { DateField } from "@/components/ui/form-controls";

describe("grade do calendário", () => {
  it("monta semanas completas de domingo a sábado", () => {
    // Agosto de 2026 começa num sábado e tem 31 dias: seis semanas.
    const weeks = calendarWeeks(2026, 8);
    expect(weeks).toHaveLength(6);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0]).toEqual([null, null, null, null, null, null, 1]);
    expect(weeks[5]).toEqual([30, 31, null, null, null, null, null]);
    // Fevereiro de 2026 começa num domingo: quatro semanas exatas.
    expect(calendarWeeks(2026, 2)).toHaveLength(4);
  });

  it("expõe linhas, cabeçalhos e células como a ARIA exige", async () => {
    const user = userEvent.setup();
    render(<DateField defaultValue="2026-08-03" label="Vencimento" name="dueDate" />);
    await user.click(screen.getByLabelText("Vencimento"));

    const grid = screen.getByRole("grid", { name: "agosto de 2026" });
    const rows = within(grid).getAllByRole("row");
    expect(rows).toHaveLength(7);
    expect(within(rows[0]!).getAllByRole("columnheader")).toHaveLength(7);
    expect(within(rows[0]!).getByRole("columnheader", { name: "Domingo" })).toBeInTheDocument();
    rows.slice(1).forEach((row) => expect(within(row).getAllByRole("gridcell")).toHaveLength(7));
  });

  it("move o foco entre os dias pelas setas", async () => {
    const user = userEvent.setup();
    render(<DateField defaultValue="2026-08-03" label="Vencimento" name="dueDate" />);
    await user.click(screen.getByLabelText("Vencimento"));

    screen.getByRole("gridcell", { name: "10 de agosto de 2026" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("gridcell", { name: "11 de agosto de 2026" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("gridcell", { name: "18 de agosto de 2026" })).toHaveFocus();
    await user.keyboard("{ArrowUp}{ArrowLeft}");
    expect(screen.getByRole("gridcell", { name: "10 de agosto de 2026" })).toHaveFocus();
    await user.keyboard("{End}");
    expect(screen.getByRole("gridcell", { name: "31 de agosto de 2026" })).toHaveFocus();
    await user.keyboard("{Home}");
    expect(screen.getByRole("gridcell", { name: "1 de agosto de 2026" })).toHaveFocus();
  });

  it("devolve o foco ao campo ao escolher o dia pelo teclado, sem reabrir", async () => {
    const user = userEvent.setup();
    render(<DateField defaultValue="2026-08-03" label="Vencimento" name="dueDate" />);
    const field = screen.getByLabelText("Vencimento");
    await user.click(field);

    screen.getByRole("gridcell", { name: "15 de agosto de 2026" }).focus();
    await user.keyboard("{Enter}");
    expect(field).toHaveValue("15/08/2026");
    expect(field).toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Já com o foco no campo, o clique abre o calendário de novo.
    await user.click(field);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("Escape dentro do calendário fecha e volta ao campo", async () => {
    const user = userEvent.setup();
    render(<DateField defaultValue="2026-08-03" label="Vencimento" name="dueDate" />);
    const field = screen.getByLabelText("Vencimento");
    await user.click(field);

    screen.getByRole("gridcell", { name: "15 de agosto de 2026" }).focus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(field).toHaveValue("03/08/2026");
  });
});
