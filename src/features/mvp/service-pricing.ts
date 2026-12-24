import { divideRounded } from "@/features/mvp/commission";
import { persistedToCents } from "@/features/mvp/money";

/** Quatro casas no percentual cobrem o que as colunas numeric aceitam. */
const percentScale = 10_000;

/**
 * Aplica um percentual a um preço em centavos inteiros, com meio centavo para cima, como o
 * `numeric` do banco. Em ponto flutuante, 5% sobre R$ 100,10 mostrava R$ 95,09 na tela e a
 * cobrança saía por R$ 95,10.
 */
export function applyPercent(price: number, percent: number) {
  const cents = persistedToCents(price) ?? 0;
  const factor = Math.max(0, 100 * percentScale + Math.round(percent * percentScale));
  return (
    divideRounded(BigInt(Math.max(0, cents)) * BigInt(factor), 100n * BigInt(percentScale)) / 100
  );
}

/** Preço de tabela depois do desconto; nunca negativo. */
export function discountedPrice(service: {
  discountType: "fixed" | "none" | "percentage";
  discountValue: number;
  listPrice: number;
}) {
  if (service.discountType === "percentage") {
    return applyPercent(service.listPrice, -service.discountValue);
  }
  if (service.discountType === "fixed") {
    const cents =
      (persistedToCents(service.listPrice) ?? 0) - (persistedToCents(service.discountValue) ?? 0);
    return Math.max(0, cents) / 100;
  }
  return service.listPrice;
}

/**
 * Valor próprio da próxima cobrança automática, alinhado à regra do settle:
 * promoção enquanto houver ciclos restantes; senão listPrice com desconto.
 */
export function currentServiceOwnRevenue(service: {
  discountType: "fixed" | "none" | "percentage";
  discountValue: number;
  listPrice: number;
  promotionalCycles: number | null;
  promotionalCyclesUsed: number;
  promotionalPrice: number | null;
}) {
  const promoRemaining =
    service.promotionalPrice !== null && service.promotionalCycles !== null
      ? Math.max(0, service.promotionalCycles - service.promotionalCyclesUsed)
      : 0;

  if (promoRemaining > 0 && service.promotionalPrice !== null) {
    return {
      amount: service.promotionalPrice,
      promoActive: true as const,
      promoRemaining,
      promoTotalCycles: service.promotionalCycles ?? 0,
    };
  }

  return {
    amount: discountedPrice(service),
    promoActive: false as const,
    promoRemaining: 0,
    promoTotalCycles: service.promotionalCycles ?? 0,
  };
}

export function promotionalStatusLabel(input: {
  promoActive: boolean;
  promoRemaining: number;
  promoTotalCycles: number;
  promotionalCyclesUsed: number;
}) {
  if (!input.promoActive) return null;
  if (input.promotionalCyclesUsed <= 0) {
    return `Promoção ativa · ${input.promoTotalCycles} primeira${input.promoTotalCycles === 1 ? "" : "s"} cobrança${input.promoTotalCycles === 1 ? "" : "s"}`;
  }
  return input.promoRemaining === 1
    ? "Promoção ativa · resta 1 cobrança"
    : `Promoção ativa · restam ${input.promoRemaining} cobranças`;
}
