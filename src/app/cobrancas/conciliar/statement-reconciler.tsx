"use client";

import { useId, useMemo, useState, type ChangeEvent } from "react";

import { FilePicker } from "@/components/ui/file-picker";
import { Icon } from "@/components/ui/icon";
import { RecordCell, RecordList, RecordRow, type RecordTone } from "@/components/ui/record-row";
import { formatDatePtBr } from "@/features/mvp/format";
import { centsToDisplay } from "@/features/mvp/money";
import {
  matchStatement,
  maxStatementSettlements,
  type MatchStatus,
  type ReconcilableCharge,
  type SettledCharge,
  type StatementMatch,
} from "@/features/reconciliation/match";
import { decodeStatement, maxStatementBytes, parseOfx } from "@/features/reconciliation/ofx";
import { countLabel } from "@/lib/text/count-label";

import { SubmitButton } from "../../_components/submit-button";
import { settleStatementMatches } from "./actions";

/** Cobrança sem data prevista (ADR-0032) também pode ser conciliada; só não tem vencimento. */
function dueNote(dueDate: string | null) {
  return dueDate ? `vence ${formatDatePtBr(dueDate)}` : "sem data prevista";
}

type Choice = { chargeId: string; checked: boolean };

type Reading = {
  fileName: string;
  ignoredDebits: number;
  matches: StatementMatch[];
  outOfRange: number;
  unreadable: number;
};

const statusInfo: Record<MatchStatus, { label: string; tone: RecordTone }> = {
  "already-paid": { label: "Já registrada", tone: "muted" },
  matched: { label: "Encontrada", tone: "positive" },
  "no-match": { label: "Sem cobrança", tone: "muted" },
  review: { label: "Conferir", tone: "warning" },
};

const listColumns = "minmax(0, 1fr) 12rem 7rem 8rem 6.5rem 1rem";
const listHead = ["Entrada no extrato", "Cobrança", "Situação", "Valor", "", ""];

function initialChoices(matches: StatementMatch[]) {
  return Object.fromEntries(
    matches.map((match) => [
      match.key,
      {
        // Só a correspondência segura chega marcada; o resto espera a escolha de quem usa.
        checked: match.status === "matched",
        chargeId: match.suggestedChargeId ?? match.candidates[0]?.chargeId ?? "",
      },
    ]),
  );
}

/**
 * Conciliação do extrato: o OFX é lido aqui no navegador, cruzado com as cobranças
 * pendentes e só as baixas marcadas vão ao servidor. O arquivo nunca é enviado.
 */
export function StatementReconciler({
  pending,
  readOnly,
  settled,
  since,
  today,
}: {
  pending: ReconcilableCharge[];
  readOnly: boolean;
  settled: SettledCharge[];
  since: string;
  today: string;
}) {
  const inputId = useId();
  const [reading, setReading] = useState<Reading | null>(null);
  const [error, setError] = useState("");
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const chargesById = useMemo(
    () => new Map(pending.map((charge) => [charge.id, charge])),
    [pending],
  );

  async function readStatement(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setError("");
    setReading(null);
    setChoices({});
    if (!file) return;
    if (file.size > maxStatementBytes) {
      setError("O extrato passa de 2 MB. Exporte um período menor.");
      return;
    }
    const parsed = parseOfx(decodeStatement(await file.arrayBuffer()));
    if (!parsed.ok) {
      setError(
        parsed.reason === "not-ofx"
          ? "Este arquivo não é um extrato OFX. No Itaú, exporte o extrato no formato OFX (Money)."
          : "O extrato não tem nenhum lançamento no período exportado.",
      );
      return;
    }
    const credits = parsed.entries.filter((entry) => entry.amountCents > 0);
    // Fora da janela não dá para checar se o pagamento já foi registrado; no futuro, a
    // baixa seria recusada. Os dois ficam de fora, contados.
    const inRange = credits.filter((entry) => entry.postedOn >= since && entry.postedOn <= today);
    const matches = matchStatement(inRange, pending, settled);
    setReading({
      fileName: file.name,
      ignoredDebits: parsed.entries.length - credits.length,
      matches,
      outOfRange: credits.length - inRange.length,
      unreadable: parsed.skipped,
    });
    setChoices(initialChoices(matches));
  }

  const matches = reading?.matches ?? [];
  const selected = matches.filter((match) => {
    const choice = choices[match.key];
    return choice?.checked && match.candidates.some((c) => c.chargeId === choice.chargeId);
  });
  const chosenTwice = new Set(
    selected
      .map((match) => choices[match.key].chargeId)
      .filter((chargeId, index, all) => all.indexOf(chargeId) !== index),
  );
  const totalCents = selected.reduce((total, match) => total + match.entry.amountCents, 0);
  const counts = matches.reduce<Record<MatchStatus, number>>(
    (total, match) => ({ ...total, [match.status]: total[match.status] + 1 }),
    { "already-paid": 0, matched: 0, "no-match": 0, review: 0 },
  );
  const blocked =
    readOnly ||
    !selected.length ||
    chosenTwice.size > 0 ||
    selected.length > maxStatementSettlements;

  const update = (key: string, change: Partial<Choice>) =>
    setChoices((current) => ({ ...current, [key]: { ...current[key], ...change } }));

  return (
    <div className="grid gap-4">
      <section className="panel-card">
        <div className="section-heading mb-4">
          <span className="section-heading__icon bg-brand-soft text-brand-strong">
            <Icon name="file" />
          </span>
          <div>
            <h2>Extrato do banco</h2>
            <p>
              Exporte o extrato em OFX (no Itaú, a opção Money/OFX) e escolha o arquivo. Ele é lido
              aqui no seu navegador e não é enviado nem guardado.
            </p>
          </div>
        </div>
        <label className="mb-2 block text-sm font-bold" htmlFor={inputId}>
          Arquivo do extrato (.ofx)
        </label>
        <FilePicker accept=".ofx,.OFX" id={inputId} onChange={readStatement} />
        {error ? (
          <p className="helper-note mt-3 text-negative" role="alert">
            <Icon className="size-4" name="alert" />
            <span>{error}</span>
          </p>
        ) : null}
        <p className="text-muted mt-3 text-xs">
          Entram as entradas de {formatDatePtBr(since)} até hoje. Só valor exato vira sugestão, e
          nenhuma baixa acontece antes de você confirmar.
        </p>
      </section>

      {reading ? (
        <section aria-labelledby={`${inputId}-result`} className="panel-card">
          <div className="section-heading mb-4">
            <span className="section-heading__icon bg-positive-soft text-positive">
              <Icon name="receipt" />
            </span>
            <div>
              <h2 id={`${inputId}-result`}>Entradas de {reading.fileName}</h2>
              <p role="status">
                {countLabel(counts.matched, "encontrada", "encontradas")}, {counts.review} para
                conferir, {counts["no-match"]} sem cobrança e{" "}
                {countLabel(counts["already-paid"], "já registrada", "já registradas")}.
              </p>
            </div>
          </div>
          {reading.outOfRange || reading.unreadable ? (
            <p className="helper-note mb-4">
              <Icon className="size-4" name="info" />
              <span>
                {reading.outOfRange
                  ? `Fora do período aceito: ${countLabel(reading.outOfRange, "entrada", "entradas")}. `
                  : ""}
                {reading.unreadable
                  ? `Sem leitura segura no arquivo, por isso ignoradas: ${countLabel(reading.unreadable, "linha", "linhas")}.`
                  : ""}
              </span>
            </p>
          ) : null}

          {matches.length ? (
            <RecordList columns={listColumns} head={listHead}>
              {matches.map((match) => {
                const choice = choices[match.key] ?? { chargeId: "", checked: false };
                const charge = chargesById.get(choice.chargeId);
                const info = statusInfo[match.status];
                const canSettle = match.candidates.length > 0;
                const duplicateChoice = choice.checked && chosenTwice.has(choice.chargeId);
                return (
                  <RecordRow
                    amount={centsToDisplay(match.entry.amountCents)}
                    amountIsMoney
                    cells={
                      <RecordCell
                        label="Cobrança"
                        note={charge ? dueNote(charge.dueDate) : undefined}
                      >
                        {/* A célula não quebra linha: nome longo corta em vez de vazar no celular. */}
                        {charge ? (
                          <span className="inline-block max-w-[12rem] truncate align-bottom">
                            {charge.clientName}
                          </span>
                        ) : (
                          "—"
                        )}
                      </RecordCell>
                    }
                    defaultOpen={match.status === "review"}
                    headingLevel={3}
                    key={match.key}
                    quickAction={
                      canSettle && !readOnly ? (
                        <label className="flex items-center gap-2 text-xs font-bold">
                          <input
                            aria-label={`Dar baixa: ${match.entry.memo || "entrada"} de ${centsToDisplay(match.entry.amountCents)} em ${formatDatePtBr(match.entry.postedOn)}`}
                            checked={choice.checked}
                            onChange={(event) =>
                              update(match.key, { checked: event.target.checked })
                            }
                            type="checkbox"
                          />
                          Dar baixa
                        </label>
                      ) : null
                    }
                    status={
                      <span
                        className={`charge-status charge-status--${
                          info.tone === "positive"
                            ? "paid"
                            : info.tone === "warning"
                              ? "pending"
                              : "cancelled"
                        }`}
                      >
                        {info.label}
                      </span>
                    }
                    subtitle={`${formatDatePtBr(match.entry.postedOn)} · ${match.paymentMethod}`}
                    title={match.entry.memo || "Entrada sem descrição"}
                    tone={duplicateChoice ? "danger" : info.tone}
                  >
                    <MatchDetails
                      chargesById={chargesById}
                      choice={choice}
                      duplicateChoice={duplicateChoice}
                      match={match}
                      onChoose={(chargeId) => update(match.key, { chargeId })}
                      pending={pending}
                    />
                  </RecordRow>
                );
              })}
            </RecordList>
          ) : (
            <p className="text-muted text-sm">
              Nenhuma entrada no período. Saídas do extrato ({reading.ignoredDebits}) não entram na
              conciliação.
            </p>
          )}

          <form
            action={settleStatementMatches}
            className="mt-4 flex flex-wrap items-center justify-between gap-3"
          >
            {selected.map((match) => (
              <span hidden key={match.key}>
                <input name="chargeId" readOnly type="hidden" value={choices[match.key].chargeId} />
                <input name="paidOn" readOnly type="hidden" value={match.entry.postedOn} />
                <input name="paymentMethod" readOnly type="hidden" value={match.paymentMethod} />
                <input
                  name="amountCents"
                  readOnly
                  type="hidden"
                  value={String(match.entry.amountCents)}
                />
              </span>
            ))}
            <p className="text-sm" role="status">
              {readOnly
                ? "No modo visitante a baixa fica desligada."
                : chosenTwice.size
                  ? "A mesma cobrança foi escolhida para duas entradas. Desmarque uma delas."
                  : selected.length
                    ? `${countLabel(selected.length, "baixa", "baixas")}, somando ${centsToDisplay(totalCents)}.`
                    : "Marque as entradas que devem dar baixa."}
            </p>
            <SubmitButton
              disabled={blocked}
              idleLabel={
                selected.length > 1 ? `Dar baixa em ${selected.length} cobranças` : "Dar baixa"
              }
              pendingLabel="Registrando…"
            />
          </form>
        </section>
      ) : null}
    </div>
  );
}

function MatchDetails({
  chargesById,
  choice,
  duplicateChoice,
  match,
  onChoose,
  pending,
}: {
  chargesById: Map<string, ReconcilableCharge>;
  choice: Choice;
  duplicateChoice: boolean;
  match: StatementMatch;
  onChoose: (chargeId: string) => void;
  pending: ReconcilableCharge[];
}) {
  const selectId = useId();
  const otherCharge = match.otherAmount ? chargesById.get(match.otherAmount.chargeId) : null;
  const chosen = chargesById.get(choice.chargeId);
  return (
    <div className="grid gap-3 text-sm">
      {chosen ? (
        <p>
          Paga <strong>{chosen.description}</strong> de {chosen.clientName},{" "}
          {chosen.dueDate
            ? `com vencimento em ${formatDatePtBr(chosen.dueDate)}`
            : "sem data prevista"}
          .
        </p>
      ) : null}
      {match.duplicateOf ? (
        <p className="helper-note">
          <Icon className="size-4" name="alert" />
          <span>
            Já existe um recebimento de {centsToDisplay(match.entry.amountCents)} de{" "}
            {match.duplicateOf.clientName} em {formatDatePtBr(match.duplicateOf.paidOn)}.
            {match.status === "already-paid"
              ? " Esta entrada parece ser ele, então nenhuma baixa é sugerida."
              : " Confira se esta entrada não é o mesmo pagamento antes de dar outra baixa."}
          </span>
        </p>
      ) : null}
      {match.status === "no-match" ? (
        <p>
          Nenhuma cobrança pendente tem exatamente {centsToDisplay(match.entry.amountCents)}.
          {otherCharge
            ? ` ${otherCharge.clientName} tem "${otherCharge.description}" de ${centsToDisplay(otherCharge.amountCents)}: valor diferente, registre na própria cobrança.`
            : " Se for de um cliente, lance como cobrança avulsa já paga na ficha dele."}
        </p>
      ) : null}
      {match.candidates.length ? (
        <div className="grid gap-1">
          <label className="font-bold" htmlFor={selectId}>
            Cobrança que esta entrada paga
          </label>
          <select
            aria-invalid={duplicateChoice || undefined}
            className="min-h-11 rounded-xl px-3"
            id={selectId}
            onChange={(event) => onChoose(event.target.value)}
            value={choice.chargeId}
          >
            {match.candidates.map((candidate) => {
              const charge = chargesById.get(candidate.chargeId);
              if (!charge) return null;
              return (
                <option key={candidate.chargeId} value={candidate.chargeId}>
                  {charge.clientName} · {charge.description} · {dueNote(charge.dueDate)}
                  {candidate.nameScore ? " · nome confere" : ""}
                </option>
              );
            })}
          </select>
          {duplicateChoice ? (
            <small className="text-negative">
              Esta cobrança já foi escolhida em outra entrada.
            </small>
          ) : (
            <small className="text-muted">
              Só aparecem cobranças pendentes com o mesmo valor
              {pending.length ? "" : " (não há nenhuma pendente)"}.
            </small>
          )}
        </div>
      ) : null}
      {match.entry.bankId ? (
        <p className="text-muted text-xs">Identificador no banco: {match.entry.bankId}</p>
      ) : null}
    </div>
  );
}
