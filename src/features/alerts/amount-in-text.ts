/**
 * Valor em reais citado num texto livre. Aceita o que as pessoas digitam, inclusive o ponto no
 * lugar da vírgula ("R$ 1.609.60"). Serve só de sugestão: quem confirma é o usuário.
 */
export function amountInText(text: string) {
  const match = text.match(/R\$\s*(\d[\d.,]*)/i);
  if (!match) return null;
  const raw = (match[1] ?? "").replace(/[.,]+$/, "");
  // Centavos são os dois últimos dígitos depois do último separador; o resto é milhar.
  const parts = raw.match(/^(.*?)[.,](\d{2})$/);
  const units = (parts ? parts[1] : raw)?.replace(/\D/g, "") ?? "";
  const value = Number(`${units || "0"}.${parts?.[2] ?? "00"}`);
  return Number.isFinite(value) && value > 0 ? value : null;
}
