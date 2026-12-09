import { fireEvent, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/(auth)/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/app/(auth)/guest-actions", () => ({ leaveGuestMode: vi.fn() }));

import { AppFrame, dismissalKey } from "@/app/_components/app-frame";
import type { AttentionItem } from "@/features/alerts/attention";

function item(
  id: string,
  title: string,
  severity: AttentionItem["severity"] = "warning",
) {
  return {
    date: "2026-12-10",
    href: "/cobrancas",
    id,
    meta: "vence em 10/12/2026",
    severity,
    source: "charge",
    subject: title,
    title,
  } satisfies AttentionItem;
}

function renderFrame(items: AttentionItem[], loading = false) {
  return render(
    <AppFrame
      attentionItems={items}
      loading={loading}
      attentionTotal={items.length}
      description="Descrição"
      fullName="Pessoa Exemplo"
      title="Visão geral"
      workspaceName="Empresa"
    >
      <p>Conteúdo</p>
    </AppFrame>,
  );
}

const panel = () =>
  screen
    .getByText("Central de atenção")
    .closest("div.panel-card") as HTMLElement;

describe("AppFrame: dispensar notificações", () => {
  beforeEach(() => window.localStorage.clear());

  it("dispensa uma notificação e lembra a escolha", async () => {
    const items = [
      item("charge-1", "Cobrança A"),
      item("charge-2", "Cobrança B", "danger"),
    ];
    renderFrame(items);

    fireEvent.click(
      screen.getByRole("button", { name: "Dispensar notificação: Cobrança A" }),
    );

    expect(within(panel()).queryByText("Cobrança A")).toBeNull();
    expect(within(panel()).getByText("Cobrança B")).toBeInTheDocument();
    expect(
      JSON.parse(window.localStorage.getItem("fate-light:dismissed-alerts")!),
    ).toEqual([dismissalKey(items[0])]);
  });

  it("limpa todas e mostra o bichinho dormindo", () => {
    renderFrame([
      item("charge-1", "Cobrança A"),
      item("domain-2", "Domínio B"),
    ]);

    fireEvent.click(
      within(panel()).getByRole("button", { name: /limpar tudo/i }),
    );

    expect(within(panel()).getByText("Tudo em ordem.")).toBeInTheDocument();
    expect(panel().querySelector(".sleepy-critter")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(
      within(panel()).queryByRole("button", { name: /limpar tudo/i }),
    ).toBeNull();
  });

  it("mostra o estado vazio quando não há notificações", () => {
    renderFrame([]);
    expect(within(panel()).getByText("Tudo em ordem.")).toBeInTheDocument();
  });

  it("um aviso dispensado volta quando a situação muda", async () => {
    const before = item("charge-1", "Cobrança A");
    window.localStorage.setItem(
      "fate-light:dismissed-alerts",
      JSON.stringify([dismissalKey(before)]),
    );
    renderFrame([
      { ...before, severity: "danger", title: "Cobrança A vencida" },
    ]);

    expect(
      await within(panel()).findByText("Cobrança A vencida"),
    ).toBeInTheDocument();
  });

  it("um aviso dispensado continua escondido em outra tela", async () => {
    const dismissedItem = item("charge-1", "Cobrança A");
    window.localStorage.setItem(
      "fate-light:dismissed-alerts",
      JSON.stringify([dismissalKey(dismissedItem)]),
    );
    renderFrame([dismissedItem]);

    expect(
      await within(panel()).findByText("Tudo em ordem."),
    ).toBeInTheDocument();
  });

  it("a tela de carregamento não apaga as dispensas", async () => {
    const dismissedItem = item("charge-1", "Cobrança A");
    window.localStorage.setItem(
      "fate-light:dismissed-alerts",
      JSON.stringify([dismissalKey(dismissedItem)]),
    );
    const { unmount } = renderFrame([], true);
    await new Promise((resolve) => setTimeout(resolve, 10));
    unmount();

    expect(
      JSON.parse(window.localStorage.getItem("fate-light:dismissed-alerts")!),
    ).toEqual([dismissalKey(dismissedItem)]);
    renderFrame([dismissedItem]);
    expect(
      await within(panel()).findByText("Tudo em ordem."),
    ).toBeInTheDocument();
  });

  it("mostra todas as notificações abertas, não só as primeiras", () => {
    renderFrame(
      Array.from({ length: 6 }, (_, index) =>
        item(`charge-${index}`, `Cobrança ${index}`),
      ),
    );
    expect(within(panel()).getAllByRole("listitem")).toHaveLength(6);
  });
});
