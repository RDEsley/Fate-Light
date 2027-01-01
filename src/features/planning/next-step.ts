import { formatCurrency } from "@/features/mvp/format";

import { forecastPayoff } from "./debt";
import { recommend, type PlanInput } from "./recommend";

export type NextStep = {
  action: { href: string; label: string } | null;
  text: string;
  title: string;
  tone: "calm" | "danger" | "ok" | "warning";
};

const money = (cents: number) => formatCurrency(cents / 100);
const organize = { href: "/financeiro/organizar", label: "Organizar meu dinheiro" };

/** Uma recomendação só, a mais importante agora. A ordem das condições é a prioridade. */
export function nextStep(
  input: PlanInput,
  context: {
    availableCents: number;
    checkedDaysAgo: number;
    firstBill: { description: string; dueLabel: string } | null;
    receivableCents: number;
  },
): NextStep {
  if (context.availableCents < 0) {
    return {
      action: { href: "#destinos", label: "Ver destinos" },
      text: `Retire ${money(-context.availableCents)} de um destino ou confira o saldo.`,
      title: "Há mais dinheiro separado do que na conta",
      tone: "warning",
    };
  }
  const suggestion = recommend({ ...input, amountCents: context.availableCents });
  if (suggestion.missingCents > 0) {
    const first = context.firstBill
      ? ` Comece por ${context.firstBill.description}, ${context.firstBill.dueLabel}.`
      : "";
    const incoming = context.receivableCents
      ? ` Há ${money(context.receivableCents)} a receber no período.`
      : "";
    return {
      action: { href: "#contas", label: "Ver contas" },
      text: `O que você tem não cobre as contas do período.${first}${incoming}`,
      title: `Faltam ${money(suggestion.missingCents)} para as contas`,
      tone: "danger",
    };
  }
  if (input.overdueCents > 0) {
    return {
      action: { href: "#contas", label: "Pagar agora" },
      text: "Você tem dinheiro para isso. Pagar primeiro evita multa e juros.",
      title: `${money(input.overdueCents)} em contas vencidas`,
      tone: "danger",
    };
  }
  if (context.checkedDaysAgo > 30) {
    return {
      action: { href: "/financeiro?action=balance#saldo", label: "Conferir saldo" },
      text: `A última conferência foi há ${context.checkedDaysAgo} dias.`,
      title: "Confira o saldo da conta",
      tone: "warning",
    };
  }
  if (!input.spendingCents) {
    return {
      action: { href: "/financeiro?action=settings#ajustes", label: "Informar gasto" },
      text: "Sem ele não dá para calcular a reserva nem o que sobra.",
      title: "Informe quanto custa o seu mês",
      tone: "warning",
    };
  }
  const stuck = input.debts.find(
    (debt) =>
      debt.balanceCents > 0 &&
      forecastPayoff(debt.balanceCents, debt.rate, debt.installmentCents) === null,
  );
  if (stuck) {
    return {
      action: { href: "#contas", label: "Ver dívida" },
      text: "A parcela não cobre os juros do mês. Vale negociar ou pagar um valor maior.",
      title: `A dívida ${stuck.name} não está diminuindo`,
      tone: "warning",
    };
  }
  const top = suggestion.rows
    .filter((row) => row.kind !== "free" && row.cents > 0)
    .sort((a, b) => b.cents - a.cents)[0];
  if (top) {
    return {
      action: organize,
      text: top.reasons[top.reasons.length - 1],
      title: `Separe ${money(top.cents)} para ${top.name}`,
      tone: "calm",
    };
  }
  return {
    action: null,
    text: "As contas do período têm dinheiro e não há nada para separar agora.",
    title: "Tudo em dia",
    tone: "ok",
  };
}
