import { centsToCanonical, parseMoneyInputToCents } from "@/features/mvp/money";

/**
 * De onde saiu o dinheiro de uma despesa, respondido na baixa (ADR-0041): da conta da empresa,
 * por fora ou dividido entre as duas. "Por fora" diz a origem — dinheiro pessoal, empréstimo ou
 * outra pessoa — e, nos dois últimos, quem.
 */
export const paidFromOptions = [
  { label: "Conta da empresa", value: "company" },
  { label: "Por fora", value: "outside" },
  { label: "Dividido", value: "split" },
] as const;

export const outsideSourceOptions = [
  { label: "Dinheiro pessoal", value: "personal" },
  { label: "Empréstimo", value: "loan" },
  { label: "Outra pessoa pagou", value: "third_party" },
] as const;

export type PaidFrom = (typeof paidFromOptions)[number]["value"];
export type OutsideSource = (typeof outsideSourceOptions)[number]["value"];

export const outsideSourceLabel: Record<OutsideSource, string> = {
  loan: "Empréstimo",
  personal: "Dinheiro pessoal",
  third_party: "Outra pessoa pagou",
};

export type PaymentSourceArgs = {
  p_company_amount?: number;
  p_outside_payer?: string;
  p_outside_source?: string;
  p_paid_by_company?: boolean;
};

export type PaymentSourceResult =
  | { args: PaymentSourceArgs; ok: true }
  | { field: "companyAmount" | "outsidePayer"; message: string; ok: false };

function isOutsideSource(value: string): value is OutsideSource {
  return outsideSourceOptions.some((option) => option.value === value);
}

/**
 * Lê a escolha do formulário e devolve os parâmetros do RPC de baixa. Sem `paidFrom` (formulário
 * antigo, alerta sem a pergunta) não manda nada e a despesa mantém o que já dizia.
 */
export function readPaymentSource(formData: FormData, amountCents: number): PaymentSourceResult {
  const paidFrom = String(formData.get("paidFrom") ?? "");
  if (paidFrom !== "outside" && paidFrom !== "split") {
    return paidFrom === "company"
      ? { args: { p_paid_by_company: true }, ok: true }
      : { args: {}, ok: true };
  }

  const rawSource = String(formData.get("outsideSource") ?? "");
  const source: OutsideSource = isOutsideSource(rawSource) ? rawSource : "personal";
  const payer = String(formData.get("outsidePayer") ?? "").trim();
  if (source !== "personal" && (payer.length < 2 || payer.length > 120)) {
    return {
      field: "outsidePayer",
      message: source === "loan" ? "Diga de quem foi o empréstimo." : "Diga quem pagou essa parte.",
      ok: false,
    };
  }
  const outside = {
    p_outside_payer: source === "personal" ? undefined : payer,
    p_outside_source: source,
  };
  if (paidFrom === "outside") return { args: { ...outside, p_paid_by_company: false }, ok: true };

  const companyCents = parseMoneyInputToCents(String(formData.get("companyAmount") ?? ""));
  if (companyCents === null || companyCents <= 0 || companyCents >= amountCents) {
    return {
      field: "companyAmount",
      message: "A parte da empresa precisa ser maior que zero e menor que o valor da despesa.",
      ok: false,
    };
  }
  return {
    args: { ...outside, p_company_amount: Number(centsToCanonical(companyCents)) },
    ok: true,
  };
}
