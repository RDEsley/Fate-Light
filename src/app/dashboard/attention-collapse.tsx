"use client";

import { useId, useSyncExternalStore, type ReactNode } from "react";

import { Icon } from "@/components/ui/icon";

const storageKey = "fate-light:attention-collapsed";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readCollapsed() {
  try {
    return window.localStorage.getItem(storageKey) === "yes";
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean) {
  try {
    if (collapsed) window.localStorage.setItem(storageKey, "yes");
    else window.localStorage.removeItem(storageKey);
  } catch {
    // Sem armazenamento (modo privado restrito): vale só até recarregar.
  }
  listeners.forEach((listener) => listener());
}

/**
 * Recolhe os valores e a lista de "Precisa de atenção", deixando só o cabeçalho com a contagem.
 * A escolha fica no navegador e vale nas próximas visitas; no servidor o bloco nasce aberto.
 */
export function AttentionCollapse({
  actions,
  children,
  head,
}: {
  /** Ações do cabeçalho, ao lado do botão de recolher. */
  actions: ReactNode;
  children: ReactNode;
  head: ReactNode;
}) {
  const bodyId = useId();
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);

  return (
    <>
      <div className="attention-agenda__head">
        {head}
        <div className="attention-agenda__actions">
          {actions}
          <button
            aria-controls={bodyId}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Mostrar detalhes" : "Recolher detalhes"}
            className="attention-agenda__toggle"
            onClick={() => writeCollapsed(!collapsed)}
            title={collapsed ? "Mostrar detalhes" : "Recolher detalhes"}
            type="button"
          >
            <Icon className="size-5" name={collapsed ? "chevron-down" : "chevron-up"} />
          </button>
        </div>
      </div>
      <div hidden={collapsed} id={bodyId}>
        {children}
      </div>
    </>
  );
}
