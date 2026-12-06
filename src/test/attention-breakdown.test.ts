import { attentionBreakdown, describeAttentionBreakdown } from "@/features/alerts/breakdown";

const today = "2026-12-05";

describe("divisão dos alertas no painel", () => {
  it("soma sempre o total de Alertas", () => {
    const breakdown = attentionBreakdown(
      {
        items: [
          { amount: 300, date: "2026-12-01", source: "charge" },
          { amount: 80, date: "2026-12-04", source: "expense" },
          { date: "2026-12-03", source: "domain" },
          { amount: 300, date: "2026-12-09", source: "charge" },
          { date: "2026-12-02", source: "manual" },
          { date: "2026-12-20", source: "adjustment" },
        ],
        reminders: 2,
        total: 6,
      },
      today,
    );
    expect(breakdown).toEqual({ late: 3, other: 2, upcoming: 1 });
    expect(breakdown.late + breakdown.other + breakdown.upcoming).toBe(6);
  });

  it("não chama ciclo de R$ 0 vencido de atrasado", () => {
    expect(
      attentionBreakdown(
        { items: [{ amount: 0, date: "2026-11-10", source: "charge" }], reminders: 0, total: 1 },
        today,
      ),
    ).toEqual({ late: 0, other: 1, upcoming: 0 });
  });

  it("conta a cobrança sem data como outro aviso, nunca como atraso", () => {
    expect(
      attentionBreakdown(
        {
          items: [{ amount: 500, date: "2026-01-02", source: "charge", undated: true }],
          reminders: 0,
          total: 1,
        },
        today,
      ),
    ).toEqual({ late: 0, other: 1, upcoming: 0 });
  });

  it("joga o excedente de uma lista cortada em a vencer, nunca em atraso", () => {
    expect(
      attentionBreakdown(
        { items: [{ amount: 10, date: "2026-12-01", source: "charge" }], reminders: 0, total: 60 },
        today,
      ),
    ).toEqual({ late: 1, other: 0, upcoming: 59 });
  });

  it("descreve só as partes que existem", () => {
    expect(describeAttentionBreakdown({ late: 2, other: 1, upcoming: 3 })).toBe(
      "2 atrasados, 3 a vencer e 1 outro aviso",
    );
    expect(describeAttentionBreakdown({ late: 1, other: 0, upcoming: 0 })).toBe("1 atrasado");
    expect(describeAttentionBreakdown({ late: 0, other: 2, upcoming: 4 })).toBe(
      "4 a vencer e 2 outros avisos",
    );
  });
});
