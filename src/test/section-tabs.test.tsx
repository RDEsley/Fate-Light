import { act, fireEvent, render, screen } from "@testing-library/react";

import { revealSection, SectionTabs } from "@/components/ui/section-tabs";

const tabs = [
  { content: <p>Resumo do cliente</p>, icon: "dashboard" as const, id: "resumo", label: "Resumo" },
  {
    content: <section id="historico-cobrancas">Histórico</section>,
    count: 3,
    icon: "receipt" as const,
    id: "cobrancas",
    label: "Cobranças",
  },
];

describe("section tabs", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("mostra só a aba ativa e troca pelo clique e pelas setas", () => {
    render(<SectionTabs label="Seções" tabs={tabs} />);

    expect(screen.getByRole("tab", { name: /resumo/i })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Histórico").closest("[role=tabpanel]")).toHaveAttribute("hidden");

    fireEvent.click(screen.getByRole("tab", { name: /cobranças/i }));
    expect(screen.getByText("Histórico").closest("[role=tabpanel]")).not.toHaveAttribute("hidden");
    expect(window.location.search).toContain("tab=cobrancas");

    fireEvent.keyDown(screen.getByRole("tab", { name: /cobranças/i }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: /resumo/i })).toHaveAttribute("aria-selected", "true");
  });

  it("abre a aba que contém a âncora pedida", () => {
    render(<SectionTabs label="Seções" tabs={tabs} />);

    act(() => revealSection("historico-cobrancas"));

    expect(screen.getByRole("tab", { name: /cobranças/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("traz a aba aberta por âncora para dentro da faixa no celular", () => {
    render(<SectionTabs label="Seções" tabs={tabs} />);
    const list = screen.getByRole("tablist");
    const tab = screen.getByRole("tab", { name: /cobranças/i });
    Object.defineProperties(list, { clientWidth: { value: 300 }, scrollWidth: { value: 700 } });
    Object.defineProperties(tab, { offsetLeft: { value: 500 }, offsetWidth: { value: 120 } });

    act(() => revealSection("historico-cobrancas"));

    expect(list.scrollLeft).toBe(410);
  });

  it("volta para a última aba usada quando a página não pede outra", () => {
    const first = render(<SectionTabs label="Seções" tabs={tabs} />);
    fireEvent.click(screen.getByRole("tab", { name: /cobranças/i }));
    first.unmount();

    render(<SectionTabs label="Seções" tabs={tabs} />);
    expect(screen.getByRole("tab", { name: /cobranças/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("respeita a aba pedida pela página acima da lembrada", () => {
    window.sessionStorage.setItem(`section-tabs:${window.location.pathname}`, "cobrancas");
    render(<SectionTabs initialTab="resumo" label="Seções" tabs={tabs} />);
    expect(screen.getByRole("tab", { name: /resumo/i })).toHaveAttribute("aria-selected", "true");
  });
});
