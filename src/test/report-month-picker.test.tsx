import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

vi.mock("@/app/relatorios/actions", () => ({
  openReportForPeriod: vi.fn(async () => undefined),
}));

import { NewReportForm } from "@/app/relatorios/new-report-form";
import {
  initialMonth,
  monthsByClient,
  neighborMonths,
} from "@/features/reports/month-availability";

const bakery = "00000002-0000-4000-8000-000000000001";
const shop = "00000002-0000-4000-8000-000000000003";
const clients = [
  { id: bakery, name: "Padaria", status: "active" },
  { id: shop, name: "Loja", status: "active" },
];

const months = monthsByClient(
  [
    { client_id: bakery, period_kind: "month", period_start: "2026-10-01" },
    { client_id: bakery, period_kind: "month", period_start: "2026-11-01" },
    { client_id: bakery, period_kind: "baseline", period_start: "2026-01-01" },
    { client_id: bakery, period_kind: "month", period_start: "2025-12-01" },
  ],
  [
    {
      client_id: bakery,
      id: "r-oct",
      period_kind: "month",
      period_start: "2026-10-01",
      status: "sent",
    },
    {
      client_id: bakery,
      id: "r-week",
      period_kind: "week",
      period_start: "2026-11-02",
      status: "draft",
    },
  ],
);

describe("disponibilidade de meses do relatório", () => {
  it("junta números e relatórios por cliente e ignora semanas e a linha de base", () => {
    expect(Object.keys(months[bakery]).sort()).toEqual(["2025-12-01", "2026-10-01", "2026-11-01"]);
    expect(months[bakery]["2026-10-01"]).toEqual({
      hasMetrics: true,
      kind: "month",
      reportId: "r-oct",
      start: "2026-10-01",
      status: "sent",
    });
    expect(months[bakery]["2026-11-01"]).toEqual({
      hasMetrics: true,
      kind: "month",
      reportId: null,
      start: "2026-11-01",
      status: null,
    });
    expect(months[shop]).toBeUndefined();
  });

  it("começa no mês pedido quando ele existe e, se não, no mais recente", () => {
    expect(initialMonth(months[bakery], "2026-10-01")).toBe("2026-10-01");
    expect(initialMonth(months[bakery], "2026-09-01")).toBe("2026-11-01");
    expect(initialMonth({}, null)).toBeNull();
  });

  it("navega só entre meses que existem", () => {
    const available = ["2026-11-01", "2025-12-01", "2026-10-01"];
    expect(neighborMonths(available, "2026-10-01")).toEqual({
      next: "2026-11-01",
      previous: "2025-12-01",
    });
    expect(neighborMonths(available, "2026-11-01").next).toBeNull();
    expect(neighborMonths(available, "2026-09-01")).toEqual({ next: null, previous: null });
  });
});

describe("seletor de relatório do mês", () => {
  it("pede o cliente antes de mostrar meses", () => {
    render(<NewReportForm clients={clients} months={months} />);
    expect(screen.getByText("Escolha o cliente para ver os meses disponíveis.")).toBeVisible();
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("mostra só os meses com números e troca o botão entre criar e abrir", () => {
    render(<NewReportForm clients={clients} defaultClientId={bakery} months={months} />);

    // Mês sem números não é botão: nem aparece como opção.
    expect(screen.queryByRole("button", { name: /setembro de 2026/ })).toBeNull();
    const november = screen.getByRole("button", { name: "novembro de 2026, Números importados" });
    expect(november).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Criar relatório" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "outubro de 2026, Enviado" }));
    expect(screen.getByRole("link", { name: "Abrir relatório" })).toHaveAttribute(
      "href",
      "/relatorios/r-oct",
    );
    expect(screen.queryByRole("button", { name: "Criar relatório" })).toBeNull();
  });

  it("pula entre os anos que têm meses", () => {
    render(<NewReportForm clients={clients} defaultClientId={bakery} months={months} />);
    expect(screen.getByRole("button", { name: "Sem meses em anos seguintes" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Ver 2025" }));
    fireEvent.click(screen.getByRole("button", { name: "dezembro de 2025, Números importados" }));
    expect(screen.getByRole("button", { name: "Criar relatório" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Sem meses em anos anteriores" })).toBeDisabled();
  });

  it("diz que não há nada quando o cliente ainda não tem números", () => {
    render(<NewReportForm clients={clients} defaultClientId={shop} months={months} />);
    expect(screen.getByText("Loja ainda não tem números importados.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Importar arquivo" })).toHaveAttribute(
      "href",
      "/relatorios?importar=1#importar-relatorio",
    );
    expect(screen.queryByRole("button", { name: /Criar relatório/ })).toBeNull();
  });

  it("avisa quando o mês do lembrete ainda não tem números", () => {
    render(
      <NewReportForm
        clients={clients}
        defaultClientId={bakery}
        months={months}
        requestedMonth="2026-12-01"
      />,
    );
    expect(
      screen.getByText(/Os números de dezembro de 2026 ainda não foram importados/),
    ).toBeVisible();
  });
});
