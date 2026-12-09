import { describe, expect, it } from "vitest";

import {
  buildManualReminder,
  greetingName,
  loadManualReminderSources,
} from "@/features/whatsapp/manual-reminder";
import {
  manualReminderText,
  reminderKindFor,
  whatsAppChatLink,
} from "@/features/whatsapp/template";

const settings = {
  footer: null,
  headerImageUrl: "https://example.test/cabecalho.png",
  pixKey: "financeiro@example.test",
  supportContact: "(61) 90000-0000 ou contato@example.test",
};

const pending = {
  clientId: "client-1",
  description: "Gestão Google Ads",
  dueDate: "2026-12-15",
  grossTotal: "1000.00",
  remindedAt: null,
  status: "pending",
};

describe("mensagem manual de cobrança", () => {
  it("escolhe o momento do lembrete pelo dia do workspace", () => {
    expect(reminderKindFor("2026-12-16", "2026-12-15")).toBe("before");
    expect(reminderKindFor("2026-12-15", "2026-12-15")).toBe("due");
    expect(reminderKindFor("2026-12-14", "2026-12-15")).toBe("overdue");
  });

  it("monta o texto do dia do vencimento com os dados em negrito e o canal", () => {
    const text = manualReminderText("due", {
      amount: "1000.00",
      contactName: "Ester",
      description: "Gestão Google Ads",
      dueDate: "2026-12-15",
      pixKey: settings.pixKey,
      supportContact: settings.supportContact,
    });
    expect(text).toBe(
      "Olá, Ester! Hoje é o dia do pagamento referente a *Gestão Google Ads*.\n\n" +
        "*Valor:* R$ 1.000,00\n*Vencimento:* 15/12/2026\n*Chave PIX:* financeiro@example.test\n\n" +
        "Após o pagamento, envie o comprovante pelo nosso canal de atendimento: " +
        "(61) 90000-0000 ou contato@example.test. Obrigado pela parceria!",
    );
  });

  it("omite a chave PIX ausente e pede o comprovante na própria conversa", () => {
    const text = manualReminderText("overdue", {
      amount: 50,
      contactName: "",
      description: "Hospedagem",
      dueDate: "2026-12-01",
      pixKey: null,
      supportContact: null,
    });
    expect(text).toContain("Olá, cliente!");
    expect(text).toContain("*Hospedagem* ainda consta em aberto.");
    expect(text).not.toContain("PIX");
    expect(text).toContain("envie o comprovante por aqui mesmo");
  });

  it("chama a pessoa pelo primeiro nome e a empresa pelo nome inteiro", () => {
    expect(greetingName("Ester Lima", "Padaria Sol")).toBe("Ester");
    expect(greetingName(null, "Studio Movimento")).toBe("Studio Movimento");
    expect(greetingName("  ", "Studio Movimento")).toBe("Studio Movimento");
  });

  it("fecha com o rodapé em itálico do WhatsApp quando configurado", () => {
    const text = manualReminderText("due", {
      amount: 300,
      contactName: "Ana",
      description: "Site",
      dueDate: "2026-12-10",
      footer: " Mensagem automática. ",
      pixKey: null,
      supportContact: null,
    });

    expect(text.endsWith("\n\n_Mensagem automática._")).toBe(true);
  });

  it("codifica o texto no link do WhatsApp", () => {
    expect(whatsAppChatLink("5561900000000", "Olá, Ana!\n*R$ 10*")).toBe(
      "https://wa.me/5561900000000?text=Ol%C3%A1%2C%20Ana!%0A*R%24%2010*",
    );
  });
});

describe("botão Cobrar da cobrança", () => {
  const contact = { name: "Ester Lima", phone: "5561900000000" };

  it("só aparece para cobrança pendente, com data e valor", () => {
    expect(buildManualReminder(pending, contact, settings, "2026-12-15", "UTC")).not.toBeNull();
    for (const charge of [
      { ...pending, status: "paid" },
      { ...pending, dueDate: null },
      { ...pending, grossTotal: "0" },
    ]) {
      expect(buildManualReminder(charge, contact, settings, "2026-12-15", "UTC")).toBeNull();
    }
  });

  it("mostra quando o lembrete foi enviado, no fuso do workspace", () => {
    const today = buildManualReminder(
      { ...pending, remindedAt: "2026-12-15T13:00:00Z" },
      contact,
      settings,
      "2026-12-15",
      "America/Sao_Paulo",
    );
    expect(today?.remindedLabel).toBe("hoje");
    // 01:00 UTC do dia 15 ainda é dia 14 em Brasília.
    const before = buildManualReminder(
      { ...pending, remindedAt: "2026-12-15T01:00:00Z" },
      contact,
      settings,
      "2026-12-15",
      "America/Sao_Paulo",
    );
    expect(before?.remindedLabel).toBe("em 14/12/2026");
  });

  it("funciona sem telefone, para copiar a mensagem", () => {
    const reminder = buildManualReminder(pending, undefined, settings, "2026-12-15", "UTC");
    expect(reminder?.phone).toBeNull();
    expect(reminder?.text).toContain("Olá, cliente!");
  });
});

describe("fontes do botão Cobrar", () => {
  // Consulta encadeável mínima: cada tabela responde com o que o teste define.
  function fakeContext(responses: Record<string, (columns: string) => unknown>) {
    const query = (table: string) => {
      let columns = "";
      const chain = {
        eq: () => chain,
        in: () => chain,
        maybeSingle: () => chain,
        select: (selected: string) => {
          columns = selected;
          return chain;
        },
        then: (resolve: (value: unknown) => unknown) => resolve(responses[table]!(columns)),
      };
      return chain;
    };
    return {
      supabase: { from: query },
      workspaceId: "workspace-1",
    } as unknown as Parameters<typeof loadManualReminderSources>[0];
  }

  it("sem a migration (coluna ausente), monta a mensagem sem rodapé, com a imagem padrão e sem o último envio", async () => {
    const missing = { data: null, error: { code: "42703", message: "column does not exist" } };
    const sources = await loadManualReminderSources(
      fakeContext({
        charges: () => missing,
        client_whatsapp_preferences: () => ({ data: [], error: null }),
        clients: () => ({
          data: [
            {
              id: "client-1",
              name: "Padaria Sol",
              phone: "(61) 90000-0000",
              responsible_name: "Ana Souza",
            },
          ],
          error: null,
        }),
        whatsapp_reminder_settings: (columns) =>
          columns.includes("message_image")
            ? missing
            : {
                data: { pix_key: "pix@example.test", support_contact: "contato@example.test" },
                error: null,
              },
      }),
      [{ clientId: "client-1", id: "charge-1" }],
    );

    expect(sources.settings).toEqual({
      footer: null,
      headerImageUrl: "/whatsapp/cabecalho-cobranca.png",
      pixKey: "pix@example.test",
      supportContact: "contato@example.test",
    });
    expect(sources.remindedAt.size).toBe(0);
    expect(sources.contacts.get("client-1")).toEqual({ name: "Ana", phone: "5561900000000" });
  });
});
