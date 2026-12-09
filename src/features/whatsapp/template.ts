import { formatCurrency, formatDatePtBr } from "@/features/mvp/format";

export type ReminderKind = "before" | "due" | "overdue";

export const reminderKindLabels: Record<ReminderKind, string> = {
  before: "Antes do vencimento",
  due: "No dia do vencimento",
  overdue: "Após o vencimento",
};

/**
 * Ordem das variáveis do corpo do template. Precisa bater com o template aprovado na Meta:
 * {{1}} nome, {{2}} serviço, {{3}} valor, {{4}} vencimento e {{5}} chave PIX.
 */
export const templateVariables = ["Nome do contato", "Serviço", "Valor", "Vencimento", "Chave PIX"];

export type ReminderMessage = {
  amount: number | string;
  contactName: string;
  description: string;
  dueDate: string;
  headerImageUrl: string | null;
  pixKey: string | null;
  recipientPhone: string;
  templateLanguage: string;
  templateName: string;
};

/**
 * A Meta recusa variáveis com quebra de linha, tabulação ou mais de quatro espaços seguidos,
 * e uma variável vazia derruba o envio inteiro.
 */
function templateText(value: string, fallback: string) {
  const clean = value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {4,}/g, " ")
    .trim();
  return (clean || fallback).slice(0, 200);
}

export function reminderBodyValues(message: Omit<ReminderMessage, "recipientPhone">) {
  return [
    templateText(message.contactName.split(/\s+/)[0] ?? "", "cliente"),
    templateText(message.description, "serviço"),
    templateText(formatCurrency(message.amount).replace(/\u00a0/g, " "), "-"),
    formatDatePtBr(message.dueDate),
    templateText(message.pixKey ?? "", "consulte a empresa"),
  ];
}

/** Corpo da requisição de envio de template da WhatsApp Cloud API. */
export function buildTemplateRequest(message: ReminderMessage) {
  const components: Array<Record<string, unknown>> = [];

  if (message.headerImageUrl) {
    components.push({
      parameters: [{ image: { link: message.headerImageUrl }, type: "image" }],
      type: "header",
    });
  }

  components.push({
    parameters: reminderBodyValues(message).map((text) => ({ text, type: "text" })),
    type: "body",
  });

  return {
    messaging_product: "whatsapp",
    template: {
      components,
      language: { code: message.templateLanguage },
      name: message.templateName,
    },
    to: message.recipientPhone,
    type: "template",
  };
}

const paymentDetails = "Valor: {{3}}\nVencimento: {{4}}\nChave PIX: {{5}}";

/**
 * Texto sugerido para cadastrar na Meta, um por momento do aviso. As cinco variáveis seguem a
 * ordem de `templateVariables`; mude o texto à vontade, mas mantenha as cinco chaves. O texto não
 * pede resposta: o sistema não lê mensagens recebidas pelo número da API.
 */
export const suggestedTemplateBodies: Record<ReminderKind, string> = {
  before:
    "Olá, {{1}}! Passando para lembrar do pagamento referente a {{2}}.\n\n" +
    `${paymentDetails}\n\n` +
    "Após o pagamento, envie o comprovante pelo nosso canal de atendimento. " +
    "Obrigado pela parceria!",
  due:
    "Olá, {{1}}! Hoje é o dia do pagamento referente a {{2}}.\n\n" +
    `${paymentDetails}\n\n` +
    "Após o pagamento, envie o comprovante pelo nosso canal de atendimento. " +
    "Obrigado pela parceria!",
  overdue:
    "Olá, {{1}}! O pagamento referente a {{2}} ainda consta em aberto.\n\n" +
    `${paymentDetails}\n\n` +
    "Se você já pagou, envie o comprovante pelo nosso canal de atendimento. " +
    "Em caso de dúvida, fale com a nossa equipe.",
};

/** Prévia do texto sugerido com dados de exemplo, como o cliente vai ler. */
export function previewReminderText(
  kind: ReminderKind,
  message: Omit<ReminderMessage, "recipientPhone" | "templateLanguage" | "templateName">,
) {
  const values = reminderBodyValues({
    ...message,
    templateLanguage: "pt_BR",
    templateName: "preview",
  });
  return suggestedTemplateBodies[kind].replace(
    /\{\{([1-5])\}\}/g,
    (_, index: string) => values[Number(index) - 1] ?? "",
  );
}

/** Momento do lembrete em relação ao vencimento, no dia do workspace. */
export function reminderKindFor(dueDate: string, today: string): ReminderKind {
  if (dueDate > today) return "before";
  return dueDate === today ? "due" : "overdue";
}

const manualOpenings: Record<ReminderKind, string> = {
  before: "Passando para lembrar do pagamento referente a",
  due: "Hoje é o dia do pagamento referente a",
  overdue: "O pagamento referente a",
};

export type ManualReminder = {
  amount: number | string;
  contactName: string;
  description: string;
  dueDate: string;
  /** Linha final opcional, como "Mensagem automática.". */
  footer?: string | null;
  pixKey: string | null;
  supportContact: string | null;
};

/**
 * Mensagem para o usuário enviar do próprio WhatsApp (ADR-0037). Segue o texto dos modelos da
 * Meta, com o negrito do WhatsApp (`*texto*`) nos dados do pagamento, e termina com o canal de
 * atendimento configurado. `contactName` já vem como deve ser chamado (primeiro nome da pessoa
 * ou o nome da empresa). Sem chave PIX, a linha some em vez de mostrar um valor vazio.
 */
export function manualReminderText(kind: ReminderKind, reminder: ManualReminder) {
  const greeting = reminder.contactName.trim() || "cliente";
  const description = reminder.description.trim() || "serviço";
  const opening =
    kind === "overdue"
      ? `${manualOpenings.overdue} *${description}* ainda consta em aberto.`
      : `${manualOpenings[kind]} *${description}*.`;
  const details = [
    `*Valor:* ${formatCurrency(reminder.amount).replace(/\u00a0/g, " ")}`,
    `*Vencimento:* ${formatDatePtBr(reminder.dueDate)}`,
    reminder.pixKey ? `*Chave PIX:* ${reminder.pixKey}` : null,
  ].filter(Boolean);
  const channel = reminder.supportContact?.trim()
    ? `pelo nosso canal de atendimento: ${reminder.supportContact.trim()}`
    : "por aqui mesmo";
  const closing =
    kind === "overdue"
      ? `Se você já pagou, envie o comprovante ${channel}. Em caso de dúvida, é só chamar.`
      : `Após o pagamento, envie o comprovante ${channel}. Obrigado pela parceria!`;

  // Rodapé em itálico do WhatsApp (`_texto_`), como o rodapé dos modelos da Meta.
  const footer = reminder.footer?.trim();
  const signature = footer ? `\n\n_${footer.replace(/_/g, "")}_` : "";
  return `Olá, ${greeting}! ${opening}\n\n${details.join("\n")}\n\n${closing}${signature}`;
}

/** Link que abre a conversa com o cliente no WhatsApp, já com a mensagem escrita. */
export function whatsAppChatLink(phone: string, text: string) {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
