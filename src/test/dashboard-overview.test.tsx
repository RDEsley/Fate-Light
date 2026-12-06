import { render, screen, within } from "@testing-library/react";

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

  it("sem alertas, avisa que está tudo em dia", () => {
    render(<AttentionAgenda rows={[]} summary="" total={0} />);
    expect(screen.getByRole("heading", { name: "Nenhuma urgência agora" })).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});
