/**
 * Limites e percentuais das sugestões do Financeiro (ADR-0044). Ficam só aqui: mudar um número
 * muda a recomendação, o simulador e os textos juntos.
 */
export const planningRules = {
  /** Contas vencidas e as que vencem nos próximos dias entram primeiro. */
  billsHorizonDays: 30,
  /** Juros ao mês, em milésimos de ponto percentual: 2% ou mais é dívida cara. */
  highMonthlyRate: 2_000,
  /** Meses completos necessários para confiar na estimativa de gasto e de receita. */
  solidHistoryMonths: 3,
  historyMonths: 6,
  /** Queda do mês fraco em relação ao mês típico que caracteriza receita variável, em %. */
  variableDropPercent: 30,
  minimumReserveMonths: 1,
  /** Aviso do plano do mês antes de estourar, em %. */
  planWarningPercent: 80,
} as const;

export const planningProfiles = {
  balanced: {
    debtPercent: 80,
    description: "Divide entre a reserva e o crescimento.",
    investPercent: 50,
    label: "Equilibrado",
    reserveMonths: { steady: 4, variable: 8 },
    reservePercent: 60,
  },
  cautious: {
    debtPercent: 60,
    description: "Prioriza a reserva e deixa mais dinheiro livre.",
    investPercent: 30,
    label: "Cauteloso",
    reserveMonths: { steady: 6, variable: 12 },
    reservePercent: 80,
  },
  growth: {
    debtPercent: 100,
    description: "Reserva menor e mais para investir.",
    investPercent: 70,
    label: "Crescimento",
    reserveMonths: { steady: 3, variable: 6 },
    reservePercent: 40,
  },
} as const;

export type PlanningProfile = keyof typeof planningProfiles;

export const planningProfileOrder: PlanningProfile[] = ["cautious", "balanced", "growth"];

export function isPlanningProfile(value: unknown): value is PlanningProfile {
  return typeof value === "string" && Object.hasOwn(planningProfiles, value);
}
