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
  storageKey,
  title,
}: {
  children: ReactNode;
  count: number;
  /** Abre mesmo recolhido: o registro citado por um alerta está aqui dentro. */
  forceOpen?: boolean;
  icon?: IconName;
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
        <span className="record-list__group-count">{count}</span>
        <span className="record-list__group-action">
          {open ? "Ocultar" : "Mostrar"}
          <Icon className="size-3.5" name="arrow-down" />
        </span>
      </button>
      {open ? children : null}
    </div>
  );
}
