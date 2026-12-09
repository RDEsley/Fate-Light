import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const recordChargeReminder = vi.fn();
vi.mock("@/app/cobrancas/reminder-actions", () => ({
  recordChargeReminder: (id: string) => recordChargeReminder(id),
}));

import {
  WhatsAppReminderButton,
  type WhatsAppReminderData,
} from "@/app/cobrancas/whatsapp-reminder-button";

const reminder: WhatsAppReminderData = {
  clientId: "client-1",
  imageUrl: null,
  phone: "5561900000000",
  remindedLabel: null,
  text: "Olá, Ana! *Valor:* R$ 10,00",
};

function openPreview(props: Partial<WhatsAppReminderData> = {}) {
  render(
    <WhatsAppReminderButton
      chargeId="charge-1"
      description="Site"
      reminder={{ ...reminder, ...props }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Cobrar no WhatsApp: Site" }));
  return screen.getByRole("dialog");
}

describe("botão Cobrar no WhatsApp", () => {
  beforeEach(() => {
    recordChargeReminder.mockResolvedValue({ ok: true, remindedAt: "2026-12-08T12:00:00Z" });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    recordChargeReminder.mockReset();
  });

  it("abre a conversa com o texto pronto e registra o envio", async () => {
    const opened = { opener: window } as unknown as Window;
    const open = vi.spyOn(window, "open").mockReturnValue(opened);
    const dialog = openPreview();

    fireEvent.click(within(dialog).getByRole("button", { name: /Abrir no WhatsApp/ }));

    expect(open).toHaveBeenCalledWith(
      `https://wa.me/5561900000000?text=${encodeURIComponent(reminder.text)}`,
      "_blank",
    );
    // A aba aberta não pode controlar o sistema de volta.
    expect(opened.opener).toBeNull();
    await waitFor(() => expect(recordChargeReminder).toHaveBeenCalledWith("charge-1"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Cobrar no WhatsApp: Site" })).toHaveAttribute(
        "title",
        "Lembrete enviado hoje",
      ),
    );
  });

  it("com a nova aba bloqueada, oferece o link e ainda registra", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    const dialog = openPreview();

    fireEvent.click(within(dialog).getByRole("button", { name: /Abrir no WhatsApp/ }));

    await waitFor(() => expect(recordChargeReminder).toHaveBeenCalled());
  });

  it("se a imagem não carrega, abre a conversa só com o texto", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const open = vi.spyOn(window, "open").mockReturnValue({} as Window);
    const dialog = openPreview({ imageUrl: "https://example.test/cabecalho.png" });

    fireEvent.click(within(dialog).getByRole("button", { name: /Enviar com imagem/ }));

    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(recordChargeReminder).toHaveBeenCalledWith("charge-1");
  });

  it("no computador copia a imagem, abre a conversa e mostra o passo de colar", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { write } });
    vi.stubGlobal(
      "ClipboardItem",
      class {
        constructor(public items: Record<string, Promise<Blob>>) {}
      },
    );
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Blob(["png"], { type: "image/png" })),
    );
    const open = vi.spyOn(window, "open").mockReturnValue({} as Window);
    const dialog = openPreview({ imageUrl: "/whatsapp/cabecalho-cobranca.png" });

    fireEvent.click(within(dialog).getByRole("button", { name: /Enviar com imagem/ }));

    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(write).toHaveBeenCalledTimes(1);
    // O link do WhatsApp não leva a imagem: a prévia diz o que falta fazer.
    expect(within(dialog).getByRole("status")).toHaveTextContent("Falta colar a imagem");
    vi.unstubAllGlobals();
  });

  it("sem telefone, deixa copiar e marcar como enviado", async () => {
    const dialog = openPreview({ phone: null });

    expect(within(dialog).queryByRole("button", { name: /Abrir no WhatsApp/ })).toBeNull();
    expect(within(dialog).getByRole("link", { name: /cadastre o telefone/ })).toHaveAttribute(
      "href",
      "/clientes/client-1",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: /Marcar como enviado/ }));
    await waitFor(() => expect(recordChargeReminder).toHaveBeenCalledWith("charge-1"));
  });

  it("avisa quando o lembrete já foi enviado", () => {
    openPreview({ remindedLabel: "hoje" });
    expect(screen.getByText(/Lembrete já enviado hoje/)).toBeInTheDocument();
  });
});
