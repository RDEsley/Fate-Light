import { render, screen } from "@testing-library/react";
import { createElement } from "react";

import { DueSummaryStrip } from "@/components/ui/due-summary-strip";
import { paidSinceForMonth, summarizeDue } from "@/features/mvp/due-summary";

describe("resumo de vencimentos", () => {
  it("separa vencidas e a vencer e soma em centavos", () => {
    const summary = summarizeDue(
      [
        { amount: "0.10", due_date: "2026-12-01" },
        { amount: 0.2, due_date: "2026-12-05" },
        { amount: "1500.00", due_date: "2026-12-06" },
        { amount: null, due_date: "2026-12-20" },
      ],
      [],
      "2026-12-06",
      "America/Sao_Paulo",
    );
    expect(summary.overdue).toEqual({ cents: 30, count: 2 });
    expect(summary.upcoming).toEqual({ cents: 150_000, count: 2 });
  });

  it("conta o pagamento no mês do fuso do workspace, não no da string UTC", () => {
    const summary = summarizeDue(
      [],
      [
        // 30/11 às 22h em Brasília: novembro, mesmo sendo 01/12 em UTC.
        { amount: "100.00", paid_at: "2026-12-01T01:00:00.000Z" },
        { amount: "250.50", paid_at: "2026-12-03T15:00:00.000Z" },
        { amount: "99.00", paid_at: null },
      ],
      "2026-12-06",
      "America/Sao_Paulo",
    );
    expect(summary.paidThisMonthCents).toBe(25_050);
  });

  it("conta a cobrança sem data no que está a receber, nunca como vencida", () => {
    const summary = summarizeDue(
      [
        { amount: "100.00", due_date: null },
        { amount: "50.00", due_date: "2026-01-01" },
      ],
      [],
      "2026-12-06",
      "America/Sao_Paulo",
    );
    expect(summary.overdue).toEqual({ cents: 5_000, count: 1 });
    expect(summary.upcoming).toEqual({ cents: 10_000, count: 1 });
  });

  it("busca os pagamentos com um dia de folga antes do mês", () => {
    expect(paidSinceForMonth("2026-12-06")).toBe("2026-11-30T00:00:00.000Z");
  });

  it("mostra a contagem junto do rótulo e apaga o que está zerado", () => {
    render(
      createElement(DueSummaryStrip, {
        paidLabel: "Recebido no mês",
        summary: {
          overdue: { cents: 683_000, count: 4 },
          paidThisMonthCents: 0,
          upcoming: { cents: 0, count: 0 },
        },
      }),
    );
    expect(screen.getByText("Vencidas · 4")).toBeInTheDocument();
    expect(screen.getByText(/6\.830,00/)).toBeInTheDocument();
    expect(screen.getByText("Recebido no mês").parentElement).toHaveAttribute("data-zero", "true");
  });
});
