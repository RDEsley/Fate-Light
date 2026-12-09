"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { SubmitButton } from "@/app/_components/submit-button";
import type { ActionState } from "@/lib/forms/action-state";

import { Icon } from "./icon";
import { pushToast } from "./toast-store";

/**
 * Fotografia do que o formulário enviaria. Campos internos do React (`$ACTION_…`) ficam de
 * fora; arquivo entra pelo nome, porque o conteúdo não muda sem trocar a escolha.
 */
export function formSnapshot(form: HTMLFormElement) {
  const entries: string[] = [];
  for (const element of Array.from(form.elements)) {
    if (
      !(element instanceof HTMLInputElement) &&
      !(element instanceof HTMLSelectElement) &&
      !(element instanceof HTMLTextAreaElement)
    ) {
      continue;
    }
    if (!element.name || element.name.startsWith("$ACTION")) continue;
    if (element instanceof HTMLInputElement) {
      if (element.type === "checkbox" || element.type === "radio") {
        entries.push(`${element.name}=${element.value}:${element.checked}`);
        continue;
      }
      if (element.type === "file") {
        entries.push(`${element.name}=${Array.from(element.files ?? [], (file) => file.name)}`);
        continue;
      }
    }
    entries.push(`${element.name}=${element.value}`);
  }
  return entries.join("\n");
}

/** Link que tira o usuário desta página dentro do app (nova aba e âncora não contam). */
function leavingLink(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const anchor = (event.target as Element | null)?.closest?.("a[href]");
  if (!(anchor instanceof HTMLAnchorElement)) return null;
  if (anchor.target && anchor.target !== "_self") return null;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === window.location.pathname && url.search === window.location.search) {
    return null;
  }
  return url;
}

/**
 * Barra de alterações não salvas, como nos apps de chat: aparece assim que algo muda,
 * oferece descartar ou salvar e segura a saída da página enquanto houver mudança pendente.
 * Fica dentro do `<form>`, então o botão de salvar envia o próprio formulário.
 */
export function UnsavedChangesBar({
  onDiscard,
  state,
}: {
  /** Volta o formulário ao que está salvo (o pai remonta o formulário). */
  onDiscard: () => void;
  /** Resultado do último envio: em sucesso, o que está na tela vira o novo "salvo". */
  state?: ActionState;
}) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const fallbackFormId = useId();
  const [formId, setFormId] = useState<string | null>(null);
  const baseline = useRef<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [attention, setAttention] = useState(0);
  // "Sair sem salvar" já é a confirmação: o navegador não pergunta de novo.
  const leaving = useRef(false);
  const savedState = state?.status === "success" ? state : null;

  // Marca o ponto de partida depois que os campos mascarados preenchem seus valores ocultos.
  useEffect(() => {
    const form = anchorRef.current?.closest("form");
    if (!form) return;
    const frame = requestAnimationFrame(() => {
      baseline.current = formSnapshot(form);
      setDirty(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [savedState]);

  useEffect(() => {
    const form = anchorRef.current?.closest("form");
    if (!form) return;
    let frame = 0;
    // Confere no quadro seguinte: os campos controlados atualizam o valor oculto ao renderizar.
    const compare = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (baseline.current === null) return;
        setDirty(formSnapshot(form) !== baseline.current);
      });
    };
    form.addEventListener("input", compare);
    form.addEventListener("change", compare);
    return () => {
      cancelAnimationFrame(frame);
      form.removeEventListener("input", compare);
      form.removeEventListener("change", compare);
    };
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!leaving.current) event.preventDefault();
    };
    const click = (event: MouseEvent) => {
      const url = leavingLink(event);
      if (!url) return;
      event.preventDefault();
      event.stopPropagation();
      setAttention((value) => value + 1);
      pushToast({
        action: {
          label: "Sair sem salvar",
          onAction: () => {
            leaving.current = true;
            window.location.assign(url.href);
          },
        },
        group: "unsaved-changes",
        message: "Salve ou descarte as alterações antes de sair desta página.",
        title: "Alterações não salvas",
        tone: "warning",
      });
    };
    window.addEventListener("beforeunload", beforeUnload);
    // Na captura, antes do roteador do Next tratar o clique no link.
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty]);

  // A barra vai para o body: dentro da página, um ancestral com transform, filter ou animação
  // vira o bloco de referência do position: fixed, e ela parava no fim da página, não da tela.
  // Fora do formulário no DOM, o botão de salvar o alcança pelo atributo form.
  useEffect(() => {
    if (!dirty) return;
    const form = anchorRef.current?.closest("form");
    if (!form) return;
    if (!form.id) form.id = `unsaved-form-${fallbackFormId.replace(/:/g, "")}`;
    setFormId(form.id);
  }, [dirty, fallbackFormId]);

  return (
    <>
      <span hidden ref={anchorRef} />
      {dirty && formId
        ? createPortal(
            <div
              aria-label="Alterações não salvas"
              className="unsaved-bar"
              data-attention={attention || undefined}
              key={attention}
              role="region"
            >
              <span className="unsaved-bar__message">
                <Icon className="size-4" name="alert" />
                Você tem alterações não salvas.
              </span>
              <span className="unsaved-bar__actions">
                <button
                  className="button button--ghost button--small"
                  onClick={onDiscard}
                  type="button"
                >
                  Descartar
                </button>
                <SubmitButton
                  className="button--small"
                  form={formId}
                  idleLabel="Salvar alterações"
                />
              </span>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
