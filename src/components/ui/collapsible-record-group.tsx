"use client";

import { useEffect, useState, type ReactNode } from "react";

import { Icon, type IconName } from "@/components/ui/icon";

/**
 * Bloco recolhível de uma lista, como "Pagas" e "Resolvidas": o que já foi feito sai do caminho
 * do que falta fazer. A escolha fica salva neste dispositivo, por lista.
 */
export function CollapsibleRecordGroup({
  children,
  count,
  forceOpen = false,
  icon = "check",
  shown,
  storageKey,
  title,
}: {
  children: ReactNode;
  /** Total do grupo no filtro inteiro, não só nesta página. */
  count: number;
  /** Abre mesmo recolhido: o registro citado por um alerta está aqui dentro. */
  forceOpen?: boolean;
  icon?: IconName;
  /** Linhas nesta página; quando é só parte do total, o cabeçalho diz "10 de 84". */
  shown?: number;
  storageKey: string;
  title: string;
}) {
  const key = `fate-light:list-group:${storageKey}`;
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      if (!forceOpen && window.localStorage.getItem(key) === "closed") setOpen(false);
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [forceOpen, key]);

  const toggle = () => {
    setOpen((current) => {
      window.localStorage.setItem(key, current ? "closed" : "open");
      return !current;
    });
  };

  return (
    <div className="record-list__section" data-open={open ? "true" : "false"}>
      <button aria-expanded={open} className="record-list__group" onClick={toggle} type="button">
        <Icon className="size-4" name={icon} />
        <span>{title}</span>
        <span className="record-list__group-count">
          {shown !== undefined && shown < count ? `${shown} de ${count}` : count}
        </span>
        <span className="record-list__group-action">
          {open ? "Ocultar" : "Mostrar"}
          <Icon className="size-3.5" name="arrow-down" />
        </span>
      </button>
      {open ? children : null}
    </div>
  );
}
