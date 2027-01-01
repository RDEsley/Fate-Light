import { fireEvent, render, screen, within } from "@testing-library/react";

import { ReportStatusControls } from "@/app/relatorios/[reportId]/report-status-controls";

vi.mock("@/app/relatorios/actions", () => ({ setReportStatus: vi.fn() }));

const report = { reportId: "r1", sentOn: null, status: "draft", today: "2026-12-06" };

describe("situação do relatório", () => {
  it("pede confirmação dizendo o que falta antes de marcar como enviado", () => {
    render(<ReportStatusControls {...report} missing={["textos do relatório", "PDF anexado"]} />);
    const button = screen.getByRole("button", { name: "Marcar como enviado" });
    expect(button).toHaveClass("button--secondary");
    expect(button).toHaveAttribute("type", "button");
    fireEvent.click(button);
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(/Ainda falta: textos do relatório e PDF anexado\./),
    ).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Marcar mesmo assim" })).toBeEnabled();
  });

  it("envia direto quando só falta o envio, sem virar a ação principal", () => {
    render(<ReportStatusControls {...report} missing={[]} status="reviewed" />);
    const button = screen.getByRole("button", { name: "Marcar como enviado" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button).toHaveClass("button--secondary");
  });
});
