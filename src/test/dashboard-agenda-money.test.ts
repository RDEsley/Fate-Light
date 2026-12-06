import { agendaMoney, agendaRows } from "@/features/dashboard/agenda-money";

const today = "2026-12-06";
const active = { status: "active" };

describe("valores da agenda do painel", () => {
  it("soma o atrasado por cliente e o que vence na semana, em centavos", () => {
    const money = agendaMoney(
      [
        { client_id: "a", client_services: active, due_date: "2026-12-01", gross_total: "0.10" },
        { client_id: "a", client_services: null, due_date: "2026-11-20", gross_total: 0.2 },
        { client_id: "b", client_services: null, due_date: "2026-12-05", gross_total: "3500.00" },
        // Hoje e o sétimo dia entram na semana; o oitavo não.
        { client_id: "c", client_services: null, due_date: "2026-12-06", gross_total: "100.00" },
        { client_id: "c", client_services: null, due_date: "2026-12-13", gross_total: "50.00" },
        { client_id: "c", client_services: null, due_date: "2026-12-14", gross_total: "999.00" },
      ],
      [],
      today,
    );
    expect(money.overdueReceivable).toEqual({ cents: 350_030, clients: 2 });
    expect(money.weekReceivable).toEqual({ cents: 15_000, count: 2 });
  });

  it("deixa de fora serviço pausado, cobrança de R$ 0 e cobrança sem data", () => {
    const money = agendaMoney(
      [
        {
          client_id: "a",
          client_services: { status: "paused" },
          due_date: "2026-12-01",
          gross_total: 100,
        },
        { client_id: "b", client_services: null, due_date: "2026-12-01", gross_total: 0 },
        { client_id: "c", client_services: null, due_date: null, gross_total: 100 },
      ],
      [],
      today,
    );
    expect(money.overdueReceivable).toEqual({ cents: 0, clients: 0 });
    expect(money.weekReceivable).toEqual({ cents: 0, count: 0 });
  });

  it("separa as despesas da semana das que já venceram", () => {
    const money = agendaMoney(
      [],
      [
        { amount: "249.00", due_date: "2026-12-04" },
        { amount: "189.90", due_date: "2026-12-11" },
        { amount: "800.00", due_date: "2026-12-14" },
      ],
      today,
    );
    expect(money.weekPayable).toEqual({ cents: 18_990, count: 1, overdueCents: 24_900 });
  });
});

describe("linhas da agenda do painel", () => {
  const rows = (overdue: number, week: number) => [
    ...Array.from({ length: overdue }, (_, index) => ({ bucket: "overdue", id: `o${index}` })),
    ...Array.from({ length: week }, (_, index) => ({ bucket: "week", id: `w${index}` })),
  ];

  it("guarda duas vagas para a semana mesmo com muitos atrasos", () => {
    const shown = agendaRows(rows(9, 5), 6);
    expect(shown.map((row) => row.id)).toEqual(["o0", "o1", "o2", "o3", "w0", "w1"]);
  });

  it("devolve as vagas que a semana não usa aos atrasados, e vice-versa", () => {
    expect(agendaRows(rows(9, 1), 6).map((row) => row.id)).toEqual([
      "o0",
      "o1",
      "o2",
      "o3",
      "o4",
      "w0",
    ]);
    expect(agendaRows(rows(1, 9), 6)).toHaveLength(6);
    expect(agendaRows(rows(3, 0), 6)).toHaveLength(3);
  });
});
