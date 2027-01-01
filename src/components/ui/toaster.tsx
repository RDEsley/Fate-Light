"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useSyncExternalStore } from "react";

import { ToastNotification } from "./toast-notification";
import {
  dismissToast,
  pushToast,
  readServerToasts,
  readToasts,
  subscribeToasts,
  type ToastTone,
} from "./toast-store";

/** Pilha única de avisos do sistema, montada uma vez no layout raiz. */
export function Toaster() {
  const toasts = useSyncExternalStore(subscribeToasts, readToasts, readServerToasts);

  return toasts.map((toast) => (
    <ToastNotification
      action={toast.action}
      // A versão entra na chave: o mesmo aviso repetido reinicia tempo e animação.
      key={`${toast.id}:${toast.version}`}
      message={toast.message}
      onDismiss={() => dismissToast(toast.id)}
      title={toast.title}
      tone={toast.tone}
    />
  ));
}

type StatusToastProps = {
  action?: { href: string; label: string };
  message: string;
  /** Parâmetro da URL que carrega o resultado da ação anterior. */
  param?: string;
  tone: ToastTone;
};

function StatusToastTrigger({ action, message, param = "status", tone }: StatusToastProps) {
  const searchParams = useSearchParams();
  // Fora do roteador (testes de unidade) não há URL a observar: dispara uma vez.
  const active = searchParams ? searchParams.get(param) : "static";
  // Ação reversível (arquivar, inativar, cancelar) deixa um token para o "Desfazer".
  const undo = searchParams?.get("undo") ?? null;

  const actionHref = action?.href;
  const actionLabel = action?.label;

  useEffect(() => {
    if (!active) return;
    const token = tone === "success" ? undo : null;
    pushToast({
      action: token
        ? { label: "Desfazer", onAction: () => runUndo(token), pendingLabel: "Desfazendo…" }
        : actionHref && actionLabel
          ? { href: actionHref, label: actionLabel }
          : undefined,
      group: "status",
      message,
      tone,
    });
    // O resultado já foi mostrado: tirá-lo da URL evita repetir o aviso ao recarregar ou
    // voltar no histórico, e faz a mesma ação repetida (pagar duas cobranças seguidas)
    // voltar a ser uma navegação nova — antes o segundo aviso simplesmente não aparecia.
    const url = new URL(window.location.href);
    if (!url.searchParams.has(param)) return;
    url.searchParams.delete(param);
    url.searchParams.delete("undo");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [active, actionHref, actionLabel, message, param, tone, undo]);

  return null;
}

/**
 * A ação de servidor revalida as telas afetadas, e o Next redesenha a página aberta com os
 * dados novos: não é preciso navegar nem recarregar para o registro voltar à lista.
 */
async function runUndo(token: string) {
  // Importada só no clique: a ação de servidor não entra no pacote de quem só mostra avisos.
  const { undoChange } = await import("@/app/_actions/undo");
  const result = await undoChange(token).catch(() => null);
  if (!result?.ok) {
    pushToast({
      group: "status",
      message: result?.message ?? "Não foi possível desfazer. Tente de novo.",
      tone: "error",
    });
    return;
  }
  pushToast({
    action: result.href ? { href: result.href, label: "Abrir" } : undefined,
    group: "status",
    message: "Alteração desfeita. O registro voltou como estava.",
    tone: "success",
  });
}

/**
 * Aviso do resultado de uma ação que terminou em redirecionamento (`?status=`). O aviso
 * vai para a pilha global, então sobrevive ao redesenho da página que o originou.
 */
export function StatusToast(props: StatusToastProps) {
  return (
    <Suspense fallback={null}>
      <StatusToastTrigger {...props} />
    </Suspense>
  );
}
