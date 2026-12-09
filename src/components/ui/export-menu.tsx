"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { Icon, type IconName } from "./icon";

export type ExportOption = {
  description: string;
  href: string;
  icon: IconName;
  label: string;
};

/**
 * "Exportar" com os formatos num menu: um botão só no cabeçalho, em vez de um por formato.
 * Os itens são links comuns com `download`: o destino é um arquivo, não uma tela.
 */
export function ExportMenu({ options }: { options: readonly ExportOption[] }) {
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const current = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(current + step + items.length) % items.length]?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className="export-menu" ref={rootRef}>
      <button
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        aria-haspopup="menu"
        className="button button--secondary"
        onClick={() => setOpen((value) => !value)}
        ref={triggerRef}
        type="button"
      >
        <Icon className="size-4" name="download" /> Exportar
        <Icon className="size-4 opacity-70" name="chevron-down" />
      </button>
      {open ? (
        <div
          aria-label="Formatos de exportação"
          className="export-menu__list"
          id={menuId}
          onKeyDown={onMenuKey}
          role="menu"
        >
          {options.map((option) => (
            <a
              className="export-menu__item"
              download
              href={option.href}
              key={option.href}
              onClick={() => setOpen(false)}
              role="menuitem"
            >
              <Icon className="size-4" name={option.icon} />
              <span>
                <strong>{option.label}</strong>
                <small>{option.description}</small>
              </span>
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}
