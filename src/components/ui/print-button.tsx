"use client";

import { Icon } from "@/components/ui/icon";

/** Abre a impressão do navegador; lá se escolhe "Salvar como PDF". */
export function PrintButton() {
  return (
    <button className="button button--primary" onClick={() => window.print()} type="button">
      <Icon className="size-4" name="download" /> Imprimir ou salvar em PDF
    </button>
  );
}
