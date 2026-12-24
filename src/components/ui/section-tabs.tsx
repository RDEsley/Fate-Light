"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { Icon, type IconName } from "@/components/ui/icon";

export type SectionTab = {
  /** Contagem opcional exibida ao lado do rótulo. */
  count?: number;
  /** Ponto de atenção (por exemplo, cobranças vencidas) no lugar de um número neutro. */
  countTone?: "danger" | "neutral";
  content: ReactNode;
  icon: IconName;
  id: string;
  label: string;
};

/** Evento que pede para mostrar a aba que contém um elemento (`detail` é o `id` dele). */
export const revealSectionEvent = "section-tabs:reveal";

function storageKey(pathname: string) {
  return `section-tabs:${pathname}`;
}

/** Mostra a aba que contém `elementId`, antes de rolar até ele ou abrir um painel. */
export function revealSection(elementId: string) {
  window.dispatchEvent(new CustomEvent(revealSectionEvent, { detail: elementId }));
}

/**
 * Abas de uma página longa. Todas as seções chegam renderizadas do servidor e só a ativa
 * aparece; assim os links antigos com `#ancora` continuam valendo: a aba que contém a
 * âncora é aberta antes da rolagem. A aba escolhida vai para `?tab=` sem recarregar e fica
 * lembrada nesta aba do navegador: depois de salvar um formulário, a página volta para a
 * mesma seção em vez de recomeçar pela primeira. `initialTab` explícito vence a lembrança.
 */
export function SectionTabs({
  initialTab,
  label,
  tabs,
}: {
  initialTab?: string;
  label: string;
  tabs: SectionTab[];
}) {
  const fallback = tabs[0]?.id ?? "";
  const tabIds = tabs.map((tab) => tab.id).join("|");
  const [active, setActive] = useState(
    initialTab && tabs.some((tab) => tab.id === initialTab) ? initialTab : fallback,
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const touched = useRef(false);

  const select = useCallback((id: string) => {
    touched.current = true;
    setActive(id);
    try {
      window.sessionStorage.setItem(storageKey(window.location.pathname), id);
    } catch {
      // Sem armazenamento a escolha vale só até a próxima navegação.
    }
    const url = new URL(window.location.href);
    url.searchParams.set("tab", id);
    url.hash = "";
    window.history.replaceState(window.history.state, "", url);
  }, []);

  // Acha a aba que contém o elemento; devolve null quando ele está fora das abas.
  const tabOf = useCallback((elementId: string) => {
    const element = document.getElementById(elementId);
    const panel = element?.closest<HTMLElement>("[data-section-tab]");
    if (!panel || !rootRef.current?.contains(panel)) return null;
    return panel.dataset.sectionTab ?? null;
  }, []);

  useEffect(() => {
    // Mostra a aba já no DOM para quem chamou poder rolar até o alvo na mesma hora; o estado
    // do React vem logo depois e confirma. flushSync não serve: o pedido pode chegar de dentro
    // de um efeito (FocusRecord), onde o React recusa renderizar de forma síncrona.
    const show = (owner: string) => {
      rootRef.current?.querySelectorAll<HTMLElement>("[data-section-tab]").forEach((panel) => {
        panel.hidden = panel.dataset.sectionTab !== owner;
      });
      setActive(owner);
    };
    const revealHash = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      if (!hash) return;
      const owner = tabOf(hash);
      if (!owner) return;
      show(owner);
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(hash)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    };
    const reveal = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const owner = typeof id === "string" ? tabOf(id) : null;
      if (owner) show(owner);
    };
    const restore = () => {
      if (initialTab || touched.current || window.location.hash.length > 1) return;
      try {
        const stored = window.sessionStorage.getItem(storageKey(window.location.pathname));
        if (stored && tabIds.split("|").includes(stored)) setActive(stored);
      } catch {
        // Sem armazenamento, abre na primeira aba.
      }
    };
    restore();
    revealHash();
    window.addEventListener("hashchange", revealHash);
    window.addEventListener(revealSectionEvent, reveal);
    return () => {
      window.removeEventListener("hashchange", revealHash);
      window.removeEventListener(revealSectionEvent, reveal);
    };
  }, [initialTab, tabIds, tabOf]);

  // Aba aberta por âncora ou lembrada: no celular ela podia ficar cortada fora da faixa. Rola só
  // a faixa; `scrollIntoView` moveria também a página.
  useEffect(() => {
    const tab = tabRefs.current.get(active);
    const list = tab?.parentElement;
    if (!tab || !list || list.scrollWidth <= list.clientWidth) return;
    list.scrollLeft = tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2;
  }, [active]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const index = tabs.findIndex((tab) => tab.id === active);
    const step =
      event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowLeft"
          ? -1
          : event.key === "Home"
            ? -index
            : event.key === "End"
              ? tabs.length - 1 - index
              : 0;
    if (!step) return;
    event.preventDefault();
    const next = tabs[(index + step + tabs.length) % tabs.length];
    if (!next) return;
    select(next.id);
    tabRefs.current.get(next.id)?.focus();
  }

  return (
    <div className="section-tabs" ref={rootRef}>
      <div aria-label={label} className="section-tabs__list" role="tablist">
        {tabs.map((tab) => {
          const selected = tab.id === active;
          return (
            <button
              aria-controls={`tab-panel-${tab.id}`}
              aria-selected={selected}
              className="section-tabs__tab"
              id={`tab-${tab.id}`}
              key={tab.id}
              onClick={() => select(tab.id)}
              onKeyDown={onKeyDown}
              ref={(node) => {
                if (node) tabRefs.current.set(tab.id, node);
                else tabRefs.current.delete(tab.id);
              }}
              role="tab"
              tabIndex={selected ? 0 : -1}
              type="button"
            >
              <Icon className="size-4" name={tab.icon} />
              <span>{tab.label}</span>
              {tab.count ? (
                <span className="section-tabs__count" data-tone={tab.countTone ?? "neutral"}>
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          aria-labelledby={`tab-${tab.id}`}
          className="section-tabs__panel"
          data-section-tab={tab.id}
          hidden={tab.id !== active}
          id={`tab-panel-${tab.id}`}
          key={tab.id}
          role="tabpanel"
          tabIndex={-1}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
