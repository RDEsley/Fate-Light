import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ImportWorkbook } from "@/app/importar/import-workbook";
import { importSummary } from "@/features/import/summary";

const { confirmSpreadsheet, previewSpreadsheet } = vi.hoisted(() => ({
  confirmSpreadsheet: vi.fn(),
  previewSpreadsheet: vi.fn(),
}));
vi.mock("@/app/importar/actions", () => ({ confirmSpreadsheet, previewSpreadsheet }));

const counts = { charges: 0, clients: 1, domains: 0, entities: 0, expenses: 0, services: 0 };

function chooseFile(container: HTMLElement) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [new File(["a"], "clientes.csv")] } });
}

describe("importação de planilha", () => {
  beforeEach(() => {
    confirmSpreadsheet.mockReset();
    previewSpreadsheet.mockReset();
  });

  it("avisa no campo quando falta o arquivo, sem ir ao servidor", () => {
    render(<ImportWorkbook />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));
    expect(screen.getByText("Selecione uma planilha antes de continuar.")).toBeInTheDocument();
    expect(previewSpreadsheet).not.toHaveBeenCalled();
  });

  it("recusa arquivo de outro tipo solto na área", () => {
    render(<ImportWorkbook />);
    const zone = screen.getByText("Escolha ou solte sua planilha aqui").closest("label")!;
    const notPrevented = fireEvent.drop(zone, {
      dataTransfer: { files: [new File(["a"], "foto.png")] },
    });
    // Cancelar o evento é o que impede o navegador de abrir o arquivo no lugar da página.
    expect(notPrevented).toBe(false);
    expect(screen.getByText("Use um arquivo .xlsx ou .csv.")).toBeInTheDocument();
  });

  it("mostra o resultado em português e tira o arquivo do campo", async () => {
    previewSpreadsheet.mockResolvedValue({
      message: "Planilha validada.",
      preview: { counts, digest: "d", issues: [], legacy: false, rowCount: 1, sourceType: "csv" },
      status: "preview",
    });
    confirmSpreadsheet.mockResolvedValue({
      message: "Importação concluída com sucesso.",
      result: { counts, duplicate: false },
      status: "success",
    });
    const { container } = render(<ImportWorkbook />);
    chooseFile(container);
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar 1 registro" }));
    expect(await screen.findByText("1 cliente")).toBeInTheDocument();
    expect(screen.queryByText("clientes.csv")).not.toBeInTheDocument();
  });

  it("resume só os tipos que entraram", () => {
    expect(importSummary({ charges: 2, clients: 1, unknown: 9 }).map(({ text }) => text)).toEqual([
      "1 cliente",
      "2 cobranças",
    ]);
    expect(importSummary(null)).toEqual([]);
  });
});
