import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { PeriodRangePicker } from "@/app/dashboard/period-range-picker";

function renderPicker() {
  return render(
    <>
      <PeriodRangePicker
        end="2026-12-31"
        label="01/12/2026 — 31/12/2026"
        start="2026-12-01"
        today="2026-12-04"
      />
      <button type="button">Depois</button>
    </>,
  );
}

describe("PeriodRangePicker", () => {
  beforeEach(() => push.mockReset());

  it("só muda a URL ao aplicar um intervalo completo", async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.click(screen.getByRole("button", { name: /Período analisado/i }));
    await user.click(screen.getByRole("gridcell", { name: "5 de dezembro de 2026" }));
    expect(screen.getByRole("button", { name: "Aplicar" })).toBeDisabled();
    expect(push).not.toHaveBeenCalled();

    await user.click(screen.getByRole("gridcell", { name: "20 de dezembro de 2026" }));
    await user.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(push).toHaveBeenCalledWith("/dashboard?period=custom&from=2026-12-05&to=2026-12-20");
  });

  it("fecha ao sair por foco e devolve o foco no Escape", async () => {
    const user = userEvent.setup();
    renderPicker();
    const trigger = screen.getByRole("button", { name: /Período analisado/i });

    await user.click(trigger);
    fireEvent.focusIn(screen.getByRole("button", { name: "Depois" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
