import { fireEvent, render, screen, within } from "@testing-library/react";

import { AttentionAgenda } from "@/app/dashboard/attention-agenda";
import { TrendChart } from "@/app/dashboard/trend-chart";
import { toAlertRows } from "@/features/alerts/board";
import { recentMonths, trendPoint } from "@/features/dashboard/trend";

const today = "2026-12-06";

describe("tendência do painel", () => {
  it("lista os seis meses civis até hoje, com o mês corrente cortado em hoje", () => {
    const months = recentMonths(today);
    expect(months.map((month) => month.start)).toEqual([
      "2026-07-01",
      "2026-08-01",
      "2026-09-01",
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
    ]);
    expect(months[0].end).toBe("2026-07-31");
    expect(months[1].end).toBe("2026-08-31");
    expect(months.at(-1)?.end).toBe(today);
    expect(months.at(-1)?.label).toBe("dez");
    expect(months.at(-1)?.longLabel).toBe("Dezembro de 2026");
  });

  it("atravessa a virada do ano", () => {
    expect(recentMonths("2027-02-10", 3).map((month) => month.start)).toEqual([
      "2026-12-01",
      "2027-01-01",
      "2027-02-01",
    ]);
  });

  it("converte a resposta da RPC em centavos e trata resposta vazia como zero", () => {
    const [month] = recentMonths(today, 1);
    expect(trendPoint(month, { expenses_paid: "539.90", own_received: 3450 })).toMatchObject({
      expensesCents: 53_990,
      revenueCents: 345_000,
    });
    expect(trendPoint(month, null)).toMatchObject({ expensesCents: 0, revenueCents: 0 });
  });

  it("traz os números exatos numa tabela para leitores de tela", () => {
    const points = recentMonths(today, 2).map((month, index) =>
      trendPoint(month, { expenses_paid: index ? "500.00" : "0", own_received: "1200.00" }),
    );
    render(<TrendChart mediaPeriodCents={335_000} points={points} />);

    const table = screen.getByRole("table", { name: /receita própria, despesas pagas/i });
    const december = within(table).getByRole("row", { name: /dezembro de 2026/i });
    expect(december).toHaveTextContent(/1\.200,00/);
    expect(december).toHaveTextContent(/700,00/);
    expect(screen.getByText(/3\.350,00/)).toBeInTheDocument();
  });
});

describe("agenda de atenção do painel", () => {
  const items = [
    {
      amount: "1350.00",
      date: "2026-10-20",
      href: "/cobrancas?focus=a" as never,
      id: "charge-a",
      meta: "",
      owner: "Studio Movimento",
      recordId: "a",
      severity: "danger" as const,
      source: "charge" as const,
      subject: "Campanha de matrículas",
      title: "",
    },
    {
      date: "2026-12-07",
      href: "/dominios?focus=b" as never,
      id: "domain-b",
      meta: "",
      owner: "Padaria",
      severity: "warning" as const,
      source: "domain" as const,
      subject: "padaria.example",
      title: "",
    },
  ];

  it("mostra prazo, tipo, dono e valor de cada item e leva ao registro", () => {
    render(
      <AttentionAgenda
        money={null}
        rows={toAlertRows(items, today)}
        summary="1 atrasado e 1 a vencer."
        total={5}
      />,
    );

    const charge = screen.getByRole("link", { name: /Campanha de matrículas/ });
    expect(charge).toHaveAttribute("href", "/cobrancas?focus=a");
    expect(charge).toHaveTextContent("Há 47 dias");
    expect(charge).toHaveTextContent("Cobrança · Studio Movimento");
    expect(charge).toHaveTextContent(/1\.350,00/);
    // Domínio não tem valor: a data ocupa o lugar.
    expect(screen.getByRole("link", { name: /padaria\.example/ })).toHaveTextContent("07/12/2026");
    expect(screen.getByRole("link", { name: /Mais 3 alertas na central/ })).toHaveAttribute(
      "href",
      "/alertas",
    );
  });

  it("recolhe os detalhes e lembra a escolha na próxima visita", () => {
    const props = {
      money: null,
      rows: toAlertRows(items, today),
      summary: "1 atrasado e 1 a vencer.",
      total: 2,
    };
    const { unmount } = render(<AttentionAgenda {...props} />);

    const toggle = screen.getByRole("button", { name: "Recolher detalhes" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Mostrar detalhes" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByRole("link", { name: /Campanha de matrículas/ })).toBeNull();
    // O cabeçalho continua: a contagem e a central de alertas não somem.
    expect(screen.getByRole("heading", { name: "2 alertas abertos" })).toBeInTheDocument();

    unmount();
    render(<AttentionAgenda {...props} />);
    expect(screen.queryByRole("link", { name: /Campanha de matrículas/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar detalhes" }));
    expect(screen.getByRole("link", { name: /Campanha de matrículas/ })).toBeInTheDocument();
  });

  it("sem alertas, avisa que está tudo em dia", () => {
    render(
      <AttentionAgenda
        money={{
          overdueReceivable: { cents: 0, clients: 0 },
          weekPayable: { cents: 0, count: 0, overdueCents: 0 },
          weekReceivable: { cents: 0, count: 0 },
        }}
        rows={[]}
        summary=""
        total={0}
      />,
    );
    expect(screen.getByRole("heading", { name: "Nenhuma urgência agora" })).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("mostra quanto está atrasado e quanto entra e sai na semana, com o filtro de destino", () => {
    render(
      <AttentionAgenda
        money={{
          overdueReceivable: { cents: 683_000, clients: 4 },
          weekPayable: { cents: 18_990, count: 1, overdueCents: 24_900 },
          weekReceivable: { cents: 268_000, count: 4 },
        }}
        rows={toAlertRows(items, today)}
        summary="1 atrasado e 1 a vencer."
        total={5}
      />,
    );

    const totals = screen.getByRole("list", { name: "Valores em jogo" });
    const late = within(totals).getByRole("link", { name: /A receber atrasado/ });
    expect(late).toHaveAttribute("href", "/cobrancas?state=overdue");
    expect(late).toHaveTextContent(/6\.830,00/);
    expect(late).toHaveTextContent("4 clientes devendo");
    expect(within(totals).getByRole("link", { name: /A receber em 7 dias/ })).toHaveAttribute(
      "href",
      "/cobrancas?state=next7",
    );
    const payable = within(totals).getByRole("link", { name: /A pagar em 7 dias/ });
    expect(payable).toHaveAttribute("href", "/despesas?due=next7");
    expect(payable).toHaveTextContent(/Mais R\$\s249,00 já vencido/);
  });
});
