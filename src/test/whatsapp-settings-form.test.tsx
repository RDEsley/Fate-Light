import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { updateWhatsAppSettings } = vi.hoisted(() => ({
  updateWhatsAppSettings: vi.fn(async (state: unknown) => state),
}));
vi.mock("@/app/configuracoes/whatsapp/actions", () => ({ updateWhatsAppSettings }));

import {
  WhatsAppSettingsForm,
  type WhatsAppSettings,
} from "@/app/configuracoes/whatsapp/whatsapp-settings-form";

const settings: WhatsAppSettings = {
  days_after: 0,
  days_before: 0,
  enabled: true,
  header_image_url: null,
  message_footer: null,
  message_image: "default",
  phone_number_id: "123456789",
  pix_key: null,
  support_contact: null,
  template_before: null,
  template_due: "cobranca_vencimento",
  template_language: "pt_BR",
  template_overdue: null,
};

function renderForm(current: WhatsAppSettings | null) {
  render(
    <WhatsAppSettingsForm
      customImageUrl={null}
      hasToken={Boolean(current)}
      readOnly={false}
      settings={current}
    />,
  );
  return screen.getByText("Envio automático pela Meta").closest("details");
}

describe("configuração do WhatsApp", () => {
  beforeEach(() => updateWhatsAppSettings.mockClear());

  it("recolhe o envio automático até alguém configurar", () => {
    expect(renderForm(null)).not.toHaveAttribute("open");
  });

  it("abre o envio automático para quem já configurou", () => {
    expect(renderForm(settings)).toHaveAttribute("open");
  });

  it("avisa quando há modelo sem dias, ou dias sem modelo, em vez de descartar", () => {
    renderForm(settings);
    fireEvent.change(screen.getByLabelText(/Modelo: antes do vencimento/), {
      target: { value: "cobranca_lembrete" },
    });
    fireEvent.change(screen.getByLabelText(/Dias depois do vencimento/), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));

    expect(screen.getByText("Informe os dias ou apague o modelo.")).toBeVisible();
    expect(screen.getByText("Informe o modelo ou deixe os dias em 0.")).toBeVisible();
    expect(updateWhatsAppSettings).not.toHaveBeenCalled();
  });
});
