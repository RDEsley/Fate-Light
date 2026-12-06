import { z } from "zod";

/**
 * Rótulos dos contatos adicionais. O banco guarda o texto em `client_contacts.role`, que já
 * existia sem tela; uma lista fechada mantém a ficha legível e o filtro previsível.
 */
export const contactLabelOptions = [
  { label: "WhatsApp", value: "WhatsApp" },
  { label: "Celular", value: "Celular" },
  { label: "Telefone fixo", value: "Telefone fixo" },
  { label: "Financeiro", value: "Financeiro" },
  { label: "Comercial", value: "Comercial" },
  { label: "Outro", value: "Outro" },
] as const;

const contactLabelValues = contactLabelOptions.map((option) => option.value) as [
  string,
  ...string[],
];

/** Mensagem do campo quando o contato chega sem e-mail e sem telefone. */
export const contactChannelMessage = "Informe um telefone ou um e-mail para este contato.";

export const clientContactSchema = z
  .object({
    email: z.union([z.literal(""), z.string().trim().toLowerCase().email().max(254)]),
    label: z.enum(contactLabelValues),
    name: z.string().trim().min(2).max(120),
    phone: z.union([z.literal(""), z.string().trim().min(7).max(32)]),
  })
  // O banco recusa contato sem canal (client_contacts_channel_check); aqui o erro vai para
  // o campo de telefone em vez de virar mensagem genérica de banco.
  .refine((values) => values.email || values.phone, {
    message: contactChannelMessage,
    path: ["phone"],
  });

export function parseClientContactForm(formData: FormData) {
  const text = (field: string) => String(formData.get(field) ?? "");
  const parsed = clientContactSchema.safeParse({
    email: text("email"),
    label: text("label") || "Outro",
    name: text("name"),
    phone: text("phone"),
  });
  if (!parsed.success) return { error: parsed.error, success: false as const };
  return {
    data: {
      email: parsed.data.email || null,
      name: parsed.data.name,
      phone: parsed.data.phone || null,
      role: parsed.data.label,
    },
    success: true as const,
  };
}

/** Link `tel:` só com os dígitos e o `+`, como o telefone principal da ficha. */
export function phoneHref(phone: string) {
  return `tel:${phone.replace(/[^+\d]/g, "")}`;
}

/** Conversa do WhatsApp com DDI 55 quando o número veio só com DDD. */
export function whatsappHref(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits.length <= 11 ? `55${digits}` : digits}`;
}
