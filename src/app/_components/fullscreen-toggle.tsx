"use client";

import { useEffect, useState } from "react";

import { Icon } from "@/components/ui/icon";

function isFullscreenActive() {
  return Boolean(document.fullscreenElement);
}

/** `menu`: item do menu do perfil; `toolbar`: botão quadrado da barra. */
export function FullscreenToggle({ variant = "toolbar" }: { variant?: "menu" | "toolbar" }) {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const sync = () => setActive(isFullscreenActive());
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggle = async () => {
    try {
      if (isFullscreenActive()) {
        await document.exitFullscreen();
        return;
      }
      await document.documentElement.requestFullscreen();
    } catch {
      // Alguns navegadores/dispositivos bloqueiam a API sem feedback útil.
    }
  };

  if (variant === "menu") {
    return (
      <button
        aria-pressed={active}
        className="hover:bg-brand-soft mt-1 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-bold"
        onClick={() => {
          void toggle();
        }}
        type="button"
      >
        <Icon className="text-muted size-4" name={active ? "minimize" : "maximize"} />
        {active ? "Sair da tela cheia" : "Tela cheia"}
      </button>
    );
  }

  return (
    <button
      aria-label={active ? "Sair da tela cheia" : "Expandir para tela cheia"}
      aria-pressed={active}
      className="cartoon-card hover:bg-brand-soft grid size-10 place-items-center"
      onClick={() => {
        void toggle();
      }}
      title={active ? "Sair da tela cheia" : "Tela cheia"}
      type="button"
    >
      <Icon className="size-[1.1rem]" name={active ? "minimize" : "maximize"} />
    </button>
  );
}
