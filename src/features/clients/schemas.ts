import { z } from "zod";

import {
  brazilianStates,
  isValidTaxId,
  normalizePostalCode,
  normalizeTaxId,
  type ClientAddress,
} from "./fiscal";
import { clientStatusValues } from "./status";

/** Aceita o endereço colado com protocolo e guarda apenas o host em minúsculas. */
const websiteSchema = z.union([
  z.literal(""),
  z
    .string()
    .trim()
    .toLowerCase()
    .transform((value) => value.replace(/^https?:\/\//, "").split("/")[0] ?? "")
    .pipe(z.string().regex(/^[a-z0-9]([a-z0-9.-]{1,251}[a-z0-9])?$/)),
]);

/** Diferente do site principal, um link extra preserva o caminho depois da barra. */
const linkUrlSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((value) => value.replace(/^https?:\/\//, "").replace(/\/+$/, ""))
  .pipe(
    z
      .string()
      .regex(/^[a-z0-9]([a-z0-9.-]{1,251}[a-z0-9])?(\/\S*)?$/)
      .max(253),
  );

export const maxClientLinks = 3;

export type ClientLink = { label: string; url: string };

/**
 * Links extras chegam como pares `linkLabel`/`linkUrl` repetidos. Uma linha só conta
 * quando tem rótulo e endereço: preencher metade é engano, não intenção.
 */
export function parseClientLinks(formData: FormData): ClientLink[] {
  const labels = formData.getAll("linkLabel").map((value) => String(value).trim());
  const urls = formData.getAll("linkUrl").map((value) => String(value).trim());
  const links: ClientLink[] = [];

  for (let index = 0; index < Math.max(labels.length, urls.length); index += 1) {
    const label = (labels[index] ?? "").slice(0, 40);
    const parsedUrl = linkUrlSchema.safeParse(urls[index] ?? "");
    if (!label || !parsedUrl.success) continue;
    links.push({ label, url: parsedUrl.data });
    if (links.length === maxClientLinks) break;
  }

  return links;
}

/**
 * Aponta a linha de link preenchida pela metade ou com endereço inválido, na chave que o
 * formulário usa para destacar o campo. `parseClientLinks` simplesmente ignora essas
 * linhas; sem este aviso o link digitado sumia ao salvar, sem explicação.
 */
export function validateClientLinks(formData: FormData) {
  const labels = formData.getAll("linkLabel").map((value) => String(value).trim());
  const urls = formData.getAll("linkUrl").map((value) => String(value).trim());
  const fieldErrors: Record<string, string> = {};

  for (let index = 0; index < Math.max(labels.length, urls.length); index += 1) {
    const label = labels[index] ?? "";
    const url = urls[index] ?? "";
    // Linha adicionada e deixada em branco não é erro: só não vira link.
    if (!label && !url) continue;
    if (!label) fieldErrors[`linkLabel:${index}`] = "Dê um nome a este link.";
    if (!url) {
      fieldErrors[`linkUrl:${index}`] = "Informe o endereço deste link.";
    } else if (!linkUrlSchema.safeParse(url).success) {
      fieldErrors[`linkUrl:${index}`] =
        "Endereço inválido. Use algo como painel.exemplo.com/cliente.";
    }
  }

  return fieldErrors;
}

/** Lê os links vindos do banco descartando o que não couber no formato esperado. */
export function readClientLinks(value: unknown): ClientLink[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (entry): entry is ClientLink =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as ClientLink).label === "string" &&
        typeof (entry as ClientLink).url === "string",
    )
    .slice(0, maxClientLinks);
}

const addressText = z.string().trim().max(160);

const clientFormSchema = z
  .object({
    addressCity: addressText,
    addressDistrict: addressText,
    addressLine1: addressText,
    addressLine2: addressText,
    addressPostalCode: z
      .string()
      .trim()
      .refine((value) => !value || normalizePostalCode(value) !== null),
    addressRegion: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.union([z.literal(""), z.enum(brazilianStates)])),
    companyName: z.string().trim().max(160),
    details: z.string().trim().max(10000),
    email: z.union([z.literal(""), z.string().trim().email().max(254)]),
    name: z.string().trim().min(2).max(160),
    notes: z.string().trim().max(5000),
    phone: z.string().trim().max(32),
    responsibleName: z
      .string()
      .trim()
      .refine((value) => !value || (value.length >= 2 && value.length <= 120)),
    status: z.enum(clientStatusValues),
    taxId: z
      .string()
      .transform(normalizeTaxId)
      .refine((value) => !value || isValidTaxId(value)),
    website: websiteSchema,
  })
  .refine((value) => !value.companyName || value.companyName.length >= 2, { path: ["companyName"] })
  .refine((value) => !value.phone || value.phone.length >= 7, { path: ["phone"] });

function optional(value: string) {
  return value || null;
}

/** Guarda só as partes preenchidas; endereço todo em branco vira `null`, não `{}`. */
function addressFrom(values: {
  addressCity: string;
  addressDistrict: string;
  addressLine1: string;
  addressLine2: string;
  addressPostalCode: string;
  addressRegion: string;
}): ClientAddress | null {
  const address: ClientAddress = {};
  if (values.addressLine1) address.line1 = values.addressLine1;
  if (values.addressLine2) address.line2 = values.addressLine2;
  if (values.addressDistrict) address.district = values.addressDistrict;
  if (values.addressCity) address.city = values.addressCity;
  if (values.addressRegion) address.region = values.addressRegion;
  const postalCode = normalizePostalCode(values.addressPostalCode);
  if (postalCode) address.postal_code = postalCode;
  return Object.keys(address).length ? address : null;
}

/**
 * Devolve o resultado do schema em vez de `null` no erro: sem o `ZodError` a action não
 * tem como dizer qual campo recusou, e o formulário voltava com um aviso genérico.
 */
export function parseClientForm(formData: FormData) {
  // Campos opcionais ausentes valem como vazios: nem todo formulário envia todos eles.
  const text = (field: string) => String(formData.get(field) ?? "");
  const parsed = clientFormSchema.safeParse({
    addressCity: text("addressCity"),
    addressDistrict: text("addressDistrict"),
    addressLine1: text("addressLine1"),
    addressLine2: text("addressLine2"),
    addressPostalCode: text("addressPostalCode"),
    addressRegion: text("addressRegion"),
    companyName: text("companyName"),
    details: text("details"),
    email: text("email").trim().toLowerCase(),
    name: formData.get("name"),
    notes: text("notes"),
    phone: text("phone"),
    responsibleName: text("responsibleName"),
    status: formData.get("status"),
    taxId: text("taxId"),
    website: text("website"),
  });

  if (!parsed.success) return { error: parsed.error, success: false as const };
  return {
    data: {
      address_json: addressFrom(parsed.data),
      commercial_status: parsed.data.status,
      details: optional(parsed.data.details),
      email: optional(parsed.data.email),
      // CPF identifica pessoa física; sem documento, o padrão continua sendo empresa.
      kind: parsed.data.taxId.length === 11 ? "person" : "company",
      links: parseClientLinks(formData),
      name: parsed.data.name,
      notes: optional(parsed.data.notes),
      phone: optional(parsed.data.phone),
      responsible_name: optional(parsed.data.responsibleName),
      tags: [],
      tax_id: optional(parsed.data.taxId),
      trade_name: optional(parsed.data.companyName),
      website: optional(parsed.data.website),
    },
    success: true as const,
  };
}

/**
 * Valor que o cliente já pagou antes do sistema existir. Vira uma única cobrança
 * quitada para que a receita continue sendo sempre a soma das cobranças.
 */
export const priorRevenueSchema = z.object({
  priorRevenue: z.coerce.number().finite().min(0.01).max(9_999_999_999_999.99),
  priorRevenueDate: z.string().date(),
  priorRevenueLabel: z.string().trim().max(200).optional(),
});

export function parsePriorRevenue(formData: FormData) {
  const raw = String(formData.get("priorRevenue") ?? "").trim();
  if (!raw || Number(raw) === 0) return { data: null, success: true as const };
  const label = String(formData.get("priorRevenueLabel") ?? "").trim();
  const parsed = priorRevenueSchema.safeParse({
    priorRevenue: raw,
    priorRevenueDate: formData.get("priorRevenueDate"),
    ...(label ? { priorRevenueLabel: label } : {}),
  });
  if (!parsed.success) return { error: parsed.error, success: false as const };
  return { data: parsed.data, success: true as const };
}
