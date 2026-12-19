"use client";

import { useSyncExternalStore } from "react";

const changeEvent = "fate-light:hash-change";
const events = ["hashchange", "popstate", changeEvent];

function subscribe(onChange: () => void) {
  events.forEach((name) => window.addEventListener(name, onChange));
  return () => events.forEach((name) => window.removeEventListener(name, onChange));
}

/** Âncora atual (`#suporte`). O servidor não a conhece, então a primeira pintura vem vazia. */
export function useLocationHash() {
  return useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );
}

/** Troca de âncora sem rolar a página. `pushState` não emite evento nenhum: avisamos aqui. */
export function pushHash(href: string) {
  window.history.pushState(null, "", href);
  window.dispatchEvent(new Event(changeEvent));
}
