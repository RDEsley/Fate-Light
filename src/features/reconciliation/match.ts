import type { StatementEntry } from "./ofx";
import { paymentMethodFromMemo } from "./ofx";

/**
 * Cruzamento do extrato com as cobranças pendentes. Regra de precaução: só valor exato
 * entra como candidato, e só é pré-marcado o que tem valor exato, nome do pagador batendo
 * com o cliente, data coerente com o vencimento e nenhum concorrente. Todo o resto vai
 * para conferência manual; nada é dado como pago sem a confirmação de quem usa.
 */

/** Teto de baixas por envio da conciliação; o servidor recusa lote maior. */
export const maxStatementSettlements = 100;

export type ReconcilableCharge = {
  amountCents: number;
  clientId: string;
  clientName: string;
  description: string;
  /** Nulo: sem data prevista (ADR-0032). Qualquer data do extrato serve para ela. */
  dueDate: string | null;
  id: string;
  /** Nome, razão social e empresas/marcas do cliente. */
  payerNames: string[];
  taxId: string | null;
};

export type SettledCharge = {
  amountCents: number;
  clientId: string;
  clientName: string;
  paidOn: string;
  payerNames: string[];
  taxId: string | null;
};

export type ChargeCandidate = {
  chargeId: string;
  daysFromDue: number;
  nameScore: number;
};

export type MatchStatus = "already-paid" | "matched" | "no-match" | "review";

export type StatementMatch = {
  candidates: ChargeCandidate[];
  entry: StatementEntry;
  /** Pagamento igual já registrado perto da data; aparece como aviso na conferência. */
  duplicateOf: { clientName: string; paidOn: string } | null;
  key: string;
  /** Cobrança pendente do mesmo pagador, mas com valor diferente: só informativo. */
  otherAmount: { chargeId: string } | null;
  paymentMethod: string;
  status: MatchStatus;
  suggestedChargeId: string | null;
};

const ignoredWords = new Set([
  "BANCO",
  "BOLETO",
  "CIA",
  "COBRANCA",
  "COM",
  "COMERCIO",
  "CRED",
  "CREDITO",
  "DAS",
  "DEP",
  "DEPOSITO",
  "DOC",
  "DOS",
  "EIRELI",
  "ENVIADO",
  "EPP",
  "ITAU",
  "LIQUIDACAO",
  "LTDA",
  "MEI",
  "PAGAMENTO",
  "PAGTO",
  "PIX",
  "QRCODE",
  "REC",
  "RECEB",
  "RECEBIDO",
  "SERVICOS",
  "SISPAG",
  "TED",
  "TEF",
  "TRANSF",
  "TRANSFERENCIA",
]);

/** Palavras com 3 letras ou mais, sem acento e sem as que todo extrato repete. */
export function nameTokens(text: string) {
  return (
    text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      // O Itaú cola a data no nome ("MARIA S04/12"): letra seguida de número vira duas palavras.
      .replace(/([A-Z])(\d)/g, "$1 $2")
      .split(/[^A-Z0-9]+/)
      .filter((token) => token.length >= 3 && !/^\d+$/.test(token) && !ignoredWords.has(token))
  );
}

/**
 * Quantas palavras do nome do cliente aparecem na descrição. O banco corta a descrição:
 * palavra final com 4 letras ou mais vale como começo do nome ("SOUZ" casa com "SOUZA").
 * CPF/CNPJ por extenso na descrição vale mais que qualquer nome.
 */
export function payerNameScore(memo: string, payerNames: string[], taxId: string | null) {
  const memoTokens = nameTokens(memo);
  const digits = memo.replace(/\D/g, "");
  let score = taxId && digits.includes(taxId) ? 3 : 0;
  const payerTokens = new Set(payerNames.flatMap(nameTokens));
  for (const token of payerTokens) {
    const hit = memoTokens.some(
      (memoToken) => memoToken === token || (memoToken.length >= 4 && token.startsWith(memoToken)),
    );
    if (hit) score += 1;
  }
  return score;
}

function daysBetween(from: string, to: string) {
  const start = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const end = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((end - start) / 86_400_000);
}

/** Pagamento muito antes do vencimento costuma ser do ciclo anterior, não deste. */
const earliestDaysBeforeDue = 45;
/** Janela da pré-marcação: até 10 dias adiantado e até 60 dias de atraso. */
const confidentWindow = { after: 60, before: 10 };
/** Pagamento igual já registrado a até 3 dias do lançamento é tratado como o mesmo. */
const duplicateDays = 3;

export function matchStatement(
  entries: StatementEntry[],
  pending: ReconcilableCharge[],
  settled: SettledCharge[],
): StatementMatch[] {
  const matches = entries
    .filter((entry) => entry.amountCents > 0)
    .map((entry, index): StatementMatch => {
      const paymentMethod = paymentMethodFromMemo(entry.memo);
      const key = `${entry.bankId || "linha"}-${index}`;
      const scoreOf = (names: string[], taxId: string | null) =>
        payerNameScore(entry.memo, names, taxId);

      const duplicates = settled.filter(
        (charge) =>
          charge.amountCents === entry.amountCents &&
          Math.abs(daysBetween(charge.paidOn, entry.postedOn)) <= duplicateDays,
      );
      const namedDuplicate = duplicates.find(
        (charge) => scoreOf(charge.payerNames, charge.taxId) > 0,
      );
      const duplicate = namedDuplicate ?? duplicates[0] ?? null;
      const duplicateOf = duplicate
        ? { clientName: duplicate.clientName, paidOn: duplicate.paidOn }
        : null;

      const candidates = pending
        .filter(
          (charge) =>
            charge.amountCents === entry.amountCents &&
            (charge.dueDate === null ||
              daysBetween(charge.dueDate, entry.postedOn) >= -earliestDaysBeforeDue),
        )
        .map((charge) => ({
          chargeId: charge.id,
          daysFromDue: charge.dueDate ? daysBetween(charge.dueDate, entry.postedOn) : 0,
          nameScore: scoreOf(charge.payerNames, charge.taxId),
        }))
        // Melhor nome primeiro; empate vai para o vencimento mais antigo, como na baixa em lote.
        .sort((a, b) => b.nameScore - a.nameScore || b.daysFromDue - a.daysFromDue);

      const otherAmountCharge = candidates.length
        ? null
        : pending.find((charge) => scoreOf(charge.payerNames, charge.taxId) > 0);
      const otherAmount = otherAmountCharge ? { chargeId: otherAmountCharge.id } : null;

      // Mesmo valor, mesmo pagador e data próxima: já foi registrado. Não sugere outra baixa.
      if (namedDuplicate) {
        return {
          candidates,
          duplicateOf,
          entry,
          key,
          otherAmount: null,
          paymentMethod,
          status: "already-paid",
          suggestedChargeId: null,
        };
      }
      if (!candidates.length) {
        return {
          candidates,
          duplicateOf,
          entry,
          key,
          otherAmount,
          paymentMethod,
          status: "no-match",
          suggestedChargeId: null,
        };
      }

      const [best] = candidates;
      const namedCandidates = candidates.filter((candidate) => candidate.nameScore > 0);
      const confident =
        best.nameScore > 0 &&
        namedCandidates.filter((candidate) => candidate.nameScore === best.nameScore).length ===
          1 &&
        best.daysFromDue >= -confidentWindow.before &&
        best.daysFromDue <= confidentWindow.after &&
        !duplicateOf;
      return {
        candidates,
        duplicateOf,
        entry,
        key,
        otherAmount: null,
        paymentMethod,
        status: confident ? "matched" : "review",
        suggestedChargeId: confident ? best.chargeId : null,
      };
    });

  // Uma cobrança não pode ser sugerida para duas entradas: as duas vão para conferência.
  const claims = new Map<string, number>();
  for (const match of matches) {
    if (match.suggestedChargeId) {
      claims.set(match.suggestedChargeId, (claims.get(match.suggestedChargeId) ?? 0) + 1);
    }
  }
  return matches.map((match) =>
    match.suggestedChargeId && (claims.get(match.suggestedChargeId) ?? 0) > 1
      ? { ...match, status: "review", suggestedChargeId: null }
      : match,
  );
}
