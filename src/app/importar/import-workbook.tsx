"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRef, useState } from "react";

import { blockedForGuest } from "@/components/guest-guard";
import { Icon } from "@/components/ui/icon";
import { pushToast } from "@/components/ui/toast-store";
import { importKinds, importSummary } from "@/features/import/summary";
import { countLabel } from "@/lib/text/count-label";
import type { ImportActionState } from "@/features/import/types";

import { confirmSpreadsheet, previewSpreadsheet } from "./actions";

const initialState: ImportActionState = { message: "", status: "idle" };

const steps = ["Escolher", "Conferir", "Confirmar"];
const acceptedFile = /\.(xlsx|csv)$/i;

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const kilobytes = bytes / 1024;
  if (kilobytes < 1024) return `${kilobytes.toFixed(0)} KB`;
  return `${(kilobytes / 1024).toFixed(1)} MB`;
}

export function ImportWorkbook() {
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState(initialState);
  const [pending, setPending] = useState<"confirm" | "preview" | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  const [dragging, setDragging] = useState(false);

  const fail = (message: string) => {
    setState({ message, status: "error" });
    pushToast({ message, tone: "error" });
  };

  const clearFile = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (inputRef.current) inputRef.current.value = "";
    setFile(null);
    setState(initialState);
  };

  // Sem tratar o "soltar", o navegador abria a planilha no lugar da página.
  const dropFile = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files;
    if (pending || !dropped.length || !inputRef.current) return;
    if (dropped.length > 1) return fail("Solte uma planilha por vez.");
    if (!acceptedFile.test(dropped[0]!.name)) return fail("Use um arquivo .xlsx ou .csv.");
    inputRef.current.files = dropped;
    setFile(dropped[0]!);
    setState(initialState);
  };

  const run = async (mode: "confirm" | "preview") => {
    if (!formRef.current || blockedForGuest()) return;
    if (!file) return fail("Selecione uma planilha antes de continuar.");
    setPending(mode);
    const formData = new FormData(formRef.current);
    if (state.preview) formData.set("digest", state.preview.digest);
    // Queda de conexão rejeita a promessa: sem o finally, os botões ficavam presos em "Analisando…".
    try {
      const nextState =
        mode === "preview"
          ? await previewSpreadsheet(formData)
          : await confirmSpreadsheet(formData);
      setState(nextState);
      pushToast({
        message: nextState.message,
        tone:
          nextState.status === "error" ||
          nextState.preview?.issues.some(({ level }) => level === "error")
            ? "error"
            : "success",
      });
      if (nextState.status === "success") {
        // Lote gravado: o arquivo sai do campo para não ser enviado de novo por engano.
        if (inputRef.current) inputRef.current.value = "";
        setFile(null);
      }
      if (mode === "preview") setAcknowledged(false);
    } catch {
      const message = "Não foi possível falar com o servidor. Confira a conexão e tente de novo.";
      setState({ ...state, message, status: "error" });
      pushToast({ message, tone: "error" });
    } finally {
      setPending(null);
    }
  };

  const issues = state.preview?.issues ?? [];
  const errorCount = issues.filter(({ level }) => level === "error").length;
  const warningCount = issues.length - errorCount;
  const hasErrors = errorCount > 0;
  const preview = state.preview;
  const fieldError = state.status === "error" ? state.message : null;
  const currentStep =
    state.status === "success" ? steps.length : preview ? 1 + Number(!hasErrors) : 0;

  return (
    <form className="space-y-5" ref={formRef}>
      <ol aria-label="Etapas da importação" className="import-steps">
        {steps.map((step, index) => (
          <li
            aria-current={index === currentStep ? "step" : undefined}
            data-state={
              index < currentStep ? "done" : index === currentStep ? "current" : undefined
            }
            key={step}
          >
            <span aria-hidden="true">
              {index < currentStep ? <Icon className="size-3.5" name="check" /> : index + 1}
            </span>
            {step}
            {index < currentStep ? <span className="sr-only">: feito</span> : null}
          </li>
        ))}
      </ol>
      <div>
        <label
          className="import-dropzone"
          data-dragging={dragging ? "true" : undefined}
          data-filled={file ? "true" : undefined}
          data-invalid={fieldError ? "true" : undefined}
          onDragLeave={() => setDragging(false)}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDrop={dropFile}
        >
          {file ? (
            <>
              <span className="bg-positive-soft text-positive grid size-12 place-items-center rounded-2xl">
                <Icon name="check" />
              </span>
              <span className="min-w-0">
                <strong className="block truncate">{file.name}</strong>
                <span className="text-muted mt-1 block text-sm">
                  {formatFileSize(file.size)} · clique para trocar
                </span>
              </span>
              <button
                aria-label="Remover arquivo selecionado"
                className="import-dropzone__clear"
                onClick={clearFile}
                type="button"
              >
                <Icon className="size-4" name="x" />
              </button>
            </>
          ) : (
            <>
              <span className="bg-brand-soft text-brand-strong grid size-12 place-items-center rounded-2xl">
                <Icon name="upload" />
              </span>
              <span>
                <strong className="block">Escolha ou solte sua planilha aqui</strong>
                <span className="text-muted mt-1 block text-sm">
                  Excel .xlsx ou CSV, até 4 MB e 1.000 registros.
                </span>
              </span>
            </>
          )}
          <input
            aria-describedby={fieldError ? "import-file-error" : undefined}
            aria-invalid={fieldError ? true : undefined}
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="sr-only"
            name="file"
            onChange={(event) => {
              setState(initialState);
              setFile(event.target.files?.[0] ?? null);
            }}
            ref={inputRef}
            required
            type="file"
          />
        </label>
        {fieldError ? (
          <p
            className="text-negative mt-2 flex items-start gap-1.5 text-sm font-semibold"
            id="import-file-error"
          >
            <Icon className="mt-0.5 size-4 shrink-0" name="alert-circle" /> {fieldError}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          className={`button ${state.preview ? "button--secondary" : "button--primary"}`}
          disabled={pending !== null}
          onClick={() => void run("preview")}
          type="button"
        >
          {pending === "preview"
            ? "Analisando…"
            : state.preview
              ? "Gerar prévia de novo"
              : "Gerar prévia"}
        </button>
      </div>

      {preview ? (
        <section className="space-y-5" aria-label="Prévia da importação">
          <dl aria-label="O que será importado" className="import-counts">
            {importKinds.map(({ icon, key, label }) => (
              <div data-zero={preview.counts[key] ? undefined : "true"} key={key}>
                <dt>
                  <Icon className="size-4" name={icon} /> {label}
                </dt>
                <dd>{preview.counts[key].toLocaleString("pt-BR")}</dd>
              </div>
            ))}
          </dl>

          {preview.issues.length ? (
            <div className="import-issues">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
                <div>
                  <h2 className="font-black">O que precisa da sua atenção</h2>
                  <p className="text-muted mt-1 text-sm">
                    Erros bloqueiam o lote inteiro. Avisos deixam importar, mas vale conferir.
                  </p>
                </div>
                <div className="flex gap-2">
                  {errorCount ? (
                    <span className="bg-negative-soft text-negative rounded-full px-3 py-1 text-xs font-black">
                      {errorCount} {errorCount === 1 ? "erro" : "erros"}
                    </span>
                  ) : null}
                  {warningCount ? (
                    <span className="bg-warning-soft text-warning rounded-full px-3 py-1 text-xs font-black">
                      {warningCount} {warningCount === 1 ? "aviso" : "avisos"}
                    </span>
                  ) : null}
                </div>
              </div>
              <ul className="max-h-80 divide-y overflow-auto">
                {/* Erros primeiro: são eles que impedem a importação de seguir. */}
                {[...preview.issues]
                  .sort((left, right) =>
                    left.level === right.level
                      ? left.row - right.row
                      : left.level === "error"
                        ? -1
                        : 1,
                  )
                  .map((item, index) => (
                    <li
                      className="flex gap-3 px-5 py-3 text-sm"
                      key={`${item.sheet}-${item.row}-${index}`}
                    >
                      <Icon
                        className={`mt-0.5 size-4 shrink-0 ${item.level === "error" ? "text-negative" : "text-warning"}`}
                        name="alert"
                      />
                      <span className="min-w-0">
                        <strong>
                          {item.sheet} · linha {item.row}
                          {item.field ? ` · coluna ${item.field}` : ""}
                        </strong>
                        <span className="text-muted mt-0.5 block">{item.message}</span>
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          ) : null}

          {preview.legacy ? (
            <label className="bg-warning-soft border-warning/25 flex items-start gap-3 rounded-xl border-2 p-4 text-sm">
              <input
                checked={acknowledged}
                className="mt-1 size-5"
                name="acknowledgeLegacy"
                onChange={(event) => setAcknowledged(event.target.checked)}
                type="checkbox"
              />
              <span>
                <strong className="block">Confirmo o mapeamento legado</strong>
                <span className="text-muted mt-1 block leading-6">
                  Planning Value e Mens/ ADS serão receita própria; despesas serão pendentes e os
                  totais manuais não serão importados.
                </span>
              </span>
            </label>
          ) : null}

          <button
            className="button button--primary"
            disabled={pending !== null || hasErrors || (preview.legacy && !acknowledged)}
            onClick={() => void run("confirm")}
            type="button"
          >
            {pending === "confirm"
              ? "Importando…"
              : `Confirmar ${countLabel(preview.rowCount, "registro", "registros")}`}
          </button>
        </section>
      ) : null}

      {state.result ? (
        <div className="import-result" role="status">
          <Icon
            className="size-5 shrink-0"
            name={state.result.duplicate ? "info" : "check-circle"}
          />
          <div>
            <h3 className="font-black">
              {state.result.duplicate ? "Nada foi duplicado" : "Tudo importado"}
            </h3>
            {state.result.duplicate ? (
              <p className="text-sm">Esta planilha já tinha entrado no sistema antes.</p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-2">
                {importSummary(state.result.counts).map(({ icon, key, text }) => (
                  <li className="entity-chip entity-chip--positive" key={key}>
                    <Icon className="size-3.5" name={icon} /> {text}
                  </li>
                ))}
              </ul>
            )}
            <Link
              className="client-detail-link mt-2 inline-block text-sm"
              href={"/clientes" as Route}
            >
              Ver clientes
            </Link>
          </div>
        </div>
      ) : null}
    </form>
  );
}
