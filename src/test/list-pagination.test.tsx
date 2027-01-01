import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AttentionAgenda } from "@/app/dashboard/attention-agenda";
import { ListPagination } from "@/components/ui/list-pagination";
import { pageOfGroups, pageOfSections, parsePageSize } from "@/features/search/pagination";

const group = (rows: string[]) => async (from: number, to: number) => ({
  count: rows.length,
  data: rows.slice(from, to + 1),
  error: null,
});
const numbered = (prefix: string, length: number) =>
  Array.from({ length }, (_, index) => `${prefix}${index + 1}`);

describe("paginação das listas", () => {
  it("começa em 15 linhas e só aceita os tamanhos oferecidos", () => {
    expect(parsePageSize(undefined)).toBe(15);
    expect(parsePageSize("500")).toBe(500);
    expect(parsePageSize("1000000")).toBe(15);
  });

  it("atravessa o bloco em aberto e o resolvido sem repetir nem pular", async () => {
    const first = group(numbered("a", 20));
    const rest = [group(numbered("p", 12))];
    const pages = await Promise.all(
      [1, 2, 3].map((page) => pageOfGroups({ first, page, rest, size: 15 })),
    );

    expect(pages.flatMap((page) => page.data)).toEqual([
      ...numbered("a", 20),
      ...numbered("p", 12),
    ]);
    expect(pages[1]?.data).toHaveLength(15);
    expect(pages[0]?.count).toBe(32);
  });

  it("conta cada bloco no filtro inteiro, não só na página", async () => {
    const sections = [
      { reads: [group(numbered("a", 5))] },
      { reads: [group([])] },
      { reads: [group(numbered("p", 84))] },
    ];
    const page = await pageOfSections({ page: 1, sections, size: 15 });
    expect(page.counts).toEqual([5, 0, 84]);
    expect(page.data).toHaveLength(15);
    const last = await pageOfSections({ page: 6, sections, size: 15 });
    expect(last.data).toEqual(numbered("p", 84).slice(70));
  });

  it("não aparece quando tudo cabe na primeira página", () => {
    render(<ListPagination label="Paginação" page={1} size={15} total={15} />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("mostra o intervalo e os links de tamanho", () => {
    render(
      <ListPagination
        hrefFor={(page, size) => `/despesas?per=${size}&page=${page}`}
        label="Paginação"
        page={2}
        size={15}
        total={40}
      />,
    );
    expect(screen.getByText("16–30 de 40")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mostrar 50 linhas por página" })).toHaveAttribute(
      "href",
      "/despesas?per=50&page=1",
    );
  });
});

describe("esconder valores na agenda do painel", () => {
  it("não marca a data como valor escondido", () => {
    render(
      <AttentionAgenda
        money={null}
        rows={[
          {
            amount: null,
            bucket: "week",
            calendarUrl: "",
            clientId: null,
            date: "2026-12-10",
            deadline: { label: "Em 3 dias", tone: "warning" },
            href: "/dominios",
            id: "domain-1",
            paidByCompany: true,
            recurring: false,
            notes: null,
            owner: null,
            recordId: null,
            recurrence: "none",
            source: "domain",
            subject: "exemplo.com.br",
            urgent: false,
          },
        ]}
        summary="1 domínio."
        total={1}
      />,
    );
    expect(screen.getByText("10/12/2026")).not.toHaveAttribute("data-financial-value");
  });
});
