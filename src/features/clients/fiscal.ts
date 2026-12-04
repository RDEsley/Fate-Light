/**
 * Dados fiscais do cliente: CPF/CNPJ, responsável e endereço, nas colunas que o banco já
 * tinha (`tax_id`, `responsible_name`, `address_json`) e que o formulário não preenchia.
 * Sem eles, quem emite nota acabava guardando CNPJ e endereço em Observações.
 */

/**
 * Só pontuação sai do número. Remover qualquer não dígito transformaria um CNPJ
 * alfanumérico (ou um erro de digitação com letra) em outro documento, sem aviso.
 */
export function normalizeTaxId(raw: string) {
  return raw.trim().replace(/[.\-/\s]/g, "");
}

function checkDigit(digits: number[], weights: number[]) {
  const sum = digits.reduce((total, digit, index) => total + digit * weights[index], 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

/** CPF (11) ou CNPJ (14) numérico com dígitos verificadores corretos. */
export function isValidTaxId(value: string) {
  if (!/^\d{11}(\d{3})?$/.test(value) || /^(\d)\1+$/.test(value)) return false;
  const digits = [...value].map(Number);
  if (digits.length === 11) {
    const first = checkDigit(digits.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
    const second = checkDigit(digits.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    return first === digits[9] && second === digits[10];
  }
  const first = checkDigit(digits.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(digits.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return first === digits[12] && second === digits[13];
}

/** Exibe o documento guardado só com dígitos na máscara de CPF ou CNPJ. */
export function formatTaxId(value: string) {
  if (/^\d{11}$/.test(value)) {
    return value.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  }
  if (/^\d{14}$/.test(value)) {
    return value.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  }
  return value;
}

export const brazilianStates = [
  "AC",
  "AL",
  "AM",
  "AP",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MG",
  "MS",
  "MT",
  "PA",
  "PB",
  "PE",
  "PI",
  "PR",
  "RJ",
  "RN",
  "RO",
  "RR",
  "RS",
  "SC",
  "SE",
  "SP",
  "TO",
] as const;

/** Chaves aceitas por `private.is_valid_client_address`, cada valor com até 160 caracteres. */
export type ClientAddress = {
  city?: string;
  district?: string;
  line1?: string;
  line2?: string;
  postal_code?: string;
  region?: string;
};

const addressKeys = ["line1", "line2", "district", "city", "region", "postal_code"] as const;

/** CEP com ou sem hífen vira 00000-000; qualquer outra coisa é recusada. */
export function normalizePostalCode(raw: string) {
  const digits = raw.trim().replace(/[.\-\s]/g, "");
  return /^\d{8}$/.test(digits) ? `${digits.slice(0, 5)}-${digits.slice(5)}` : null;
}

/** Lê o endereço vindo do banco ignorando o que não for texto em uma chave conhecida. */
export function readClientAddress(value: unknown): ClientAddress {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const address: ClientAddress = {};
  for (const key of addressKeys) {
    const entry = record[key];
    if (typeof entry === "string" && entry.trim()) address[key] = entry.trim();
  }
  return address;
}

/** Endereço em até duas linhas: rua e complemento; bairro, cidade/UF e CEP. */
export function formatClientAddress(address: ClientAddress) {
  const street = [address.line1, address.line2].filter(Boolean).join(", ");
  const place = [address.city, address.region].filter(Boolean).join("/");
  const area = [address.district, place, address.postal_code].filter(Boolean).join(" · ");
  return [street, area].filter(Boolean);
}
