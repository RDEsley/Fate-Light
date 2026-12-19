"use client";

import { useEffect, useState } from "react";

import { Icon } from "@/components/ui/icon";

export const financialPrivacyStorageKey = "fate-light:hide-financial-values";
export const financialPrivacyHiddenClass = "financial-privacy--hidden";

function applyHidden(hidden: boolean) {
  document.documentElement.classList.toggle(financialPrivacyHiddenClass, hidden);
}

/**
 * Esconde os valores em dinheiro do sistema inteiro (painel, listas, fichas, modais). Só o que
 * está marcado com `data-financial-value` some; datas, quantidades e nomes continuam à vista. A
 * escolha fica no dispositivo e vale para todas as abas abertas.
 */
/** `menu`: item do menu do perfil; `toolbar`: botão quadrado com ícone. */
export function FinancialPrivacyToggle({ variant = "toolbar" }: { variant?: "menu" | "toolbar" }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const sync = () => {
      const next = window.localStorage.getItem(financialPrivacyStorageKey) === "on";
      setHidden(next);
      applyHidden(next);
    };
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === financialPrivacyStorageKey) sync();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggle = () => {
    const next = !hidden;
    window.localStorage.setItem(financialPrivacyStorageKey, next ? "on" : "off");
    setHidden(next);
    applyHidden(next);
  };

  if (variant === "menu") {
    return (
      <button
        aria-pressed={hidden}
        className="hover:bg-brand-soft mt-1 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-bold"
        onClick={toggle}
        type="button"
      >
        <Icon className="text-muted size-4" name={hidden ? "eye" : "eye-off"} />
        {hidden ? "Mostrar valores" : "Esconder valores"}
      </button>
    );
  }

  return (
    <button
      aria-label={hidden ? "Mostrar valores" : "Esconder valores"}
      aria-pressed={hidden}
      className="cartoon-card hover:bg-brand-soft grid size-10 place-items-center"
      onClick={toggle}
      title={hidden ? "Mostrar valores" : "Esconder valores"}
      type="button"
    >
      <Icon className="size-[1.1rem]" name={hidden ? "eye" : "eye-off"} />
    </button>
  );
}
