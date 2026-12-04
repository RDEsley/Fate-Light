/**
 * Natureza de um valor adicional (ADR-0018): receita própria entra no faturamento; repasse é
 * dinheiro de terceiro e fica fora. A mesma escolha vale para o adicional da cobrança e para o
 * valor extra recebido junto de um pagamento (ADR-0030).
 */
export const additionalNatureOptions = [
  { description: "Soma na sua receita", label: "É minha receita", value: "revenue" },
  {
    description: "Dinheiro de terceiro; fica fora da receita",
    label: "É repasse",
    value: "passthrough",
  },
];
