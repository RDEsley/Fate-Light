/**
 * Celular brasileiro sem o nono dígito (`9881-8808`): todos ganharam o 9 em 2016. Fixo começa com
 * 2 a 5 e fica como está; com 9 dígitos, só celular, que sempre começa com 9.
 */
function brazilianNumber(national: string): string | null {
  const match = /^([1-9][1-9])(\d{8,9})$/.exec(national);
  const areaCode = match?.[1];
  const local = match?.[2];
  if (!areaCode || !local) return null;
  if (local.length === 9) return local.startsWith("9") ? `55${areaCode}${local}` : null;
  if (/^[6-9]/.test(local)) return `55${areaCode}9${local}`;
  if (/^[2-5]/.test(local)) return `55${areaCode}${local}`;
  return null;
}

/** Número já com DDI. Os do Brasil passam pela mesma regra do nono dígito. */
function internationalNumber(digits: string): string | null {
  if (digits.startsWith("55")) return brazilianNumber(digits.slice(2));
  return digits.length >= 11 && digits.length <= 15 && !digits.startsWith("0") ? digits : null;
}

/**
 * Converte o telefone cadastrado no formato que a Meta espera: só dígitos, com DDI.
 * - `+` ou `00` na frente: o DDI já vem no número.
 * - Um `0` na frente: discagem nacional, com ou sem código de operadora (`0 41 61 …`).
 * - Sem prefixo: 10 ou 11 dígitos são DDD + número do Brasil; 12 a 15 já trazem o DDI.
 * Qualquer outra coisa é recusada, para não enviar a cobrança para o número errado.
 */
export function normalizeWhatsAppPhone(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;

  if (raw.startsWith("+")) return internationalNumber(digits);
  if (digits.startsWith("00")) return internationalNumber(digits.slice(2));
  if (digits.startsWith("0")) {
    const national = digits.slice(1);
    if (national.length === 10 || national.length === 11) return brazilianNumber(national);
    // Código de operadora com dois dígitos antes do DDD.
    if (national.length === 12 || national.length === 13) {
      return brazilianNumber(national.slice(2));
    }
    return null;
  }
  if (digits.length === 10 || digits.length === 11) return brazilianNumber(digits);
  if (digits.length >= 12 && digits.length <= 15) return internationalNumber(digits);
  return null;
}

/** Exibe `5561999991234` como `+55 (61) 99999-1234`; outros países ficam só com `+`. */
export function formatWhatsAppPhone(value: string): string {
  const match = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(value);
  if (!match) return `+${value}`;
  return `+55 (${match[1]}) ${match[2]}-${match[3]}`;
}
