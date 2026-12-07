"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { CalendarGrid, calendarDayLabel } from "@/components/ui/calendar-grid";
import { scrollPopoverIntoView } from "@/components/ui/disclosure-auto-scroll";
import { Icon } from "@/components/ui/icon";
import { formatDatePtBr } from "@/features/mvp/format";

function pad(value: number, size = 2) {
  return value.toString().padStart(size, "0");
}

/**
 * Seletor de intervalo do dashboard e das listas: o primeiro clique marca o início, o segundo
 * o fim, e só "Aplicar" muda a URL. Assim uma escolha pela metade nunca recarrega os totais.
 */
export function PeriodRangePicker({
  baseHref = "/dashboard?period=custom",
  end,
  label,
  start,
  title = "Período analisado",
  today,
}: {
  /** Endereço que recebe `from` e `to`, já com os outros filtros da tela. */
  baseHref?: string;
  end: string;
  label: string;
  start: string;
  title?: string;
  today: string;
}) {
  const router = useRouter();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // "Todo o período" começa em 0001-01-01; o calendário abre no fim para não cair no ano 1.
  const initialStart = start < "1900-01-01" ? end : start;
  const [from, setFrom] = useState(initialStart);
  const [to, setTo] = useState<string | null>(end);
  const [hovered, setHovered] = useState<string | null>(null);
  const [cursor, setCursor] = useState(`${end.slice(0, 7)}-01`);

  useEffect(() => {
    if (!open) return;
    const closeWhenOutside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      // O foco volta ao gatilho em vez de se perder no corpo da página.
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeWhenOutside);
    // Sair por Tab também fecha: sem isso o painel ficava aberto sobre o resto da página.
    document.addEventListener("focusin", closeWhenOutside);
    document.addEventListener("keydown", closeWithEscape);
    return () => {
      document.removeEventListener("pointerdown", closeWhenOutside);
      document.removeEventListener("focusin", closeWhenOutside);
      document.removeEventListener("keydown", closeWithEscape);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    scrollPopoverIntoView(
      rootRef.current?.querySelector<HTMLElement>(".period-picker__panel") ?? null,
    );
  }, [open]);

  const toggle = () => {
    if (!open) {
      setFrom(initialStart);
      setTo(end);
      setCursor(`${end.slice(0, 7)}-01`);
    }
    setOpen(!open);
  };

  const [year, month] = cursor.split("-").map(Number);
  const monthTitle = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    timeZone: "UTC",
    year: "numeric",
  }).format(new Date(`${cursor}T00:00:00.000Z`));
  const dayIso = (day: number) => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
  const moveMonth = (offset: number) =>
    setCursor(new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10));

  // Enquanto falta o fim, o trecho sob o ponteiro mostra como ficaria o intervalo.
  const rangeEnd = to ?? (hovered && hovered >= from ? hovered : from);

  const choose = (iso: string) => {
    if (to === null && iso >= from) {
      setTo(iso);
      return;
    }
    setFrom(iso);
    setTo(null);
  };

  const apply = () => {
    if (!to) return;
    setOpen(false);
    const separator = baseHref.includes("?") ? "&" : "?";
    router.push(`${baseHref}${separator}from=${from}&to=${to}` as Route);
  };

  return (
    <div className="period-picker" ref={rootRef}>
      <button
        aria-controls={panelId}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="period-picker__trigger"
        onClick={toggle}
        ref={triggerRef}
        type="button"
      >
        <span className="bg-brand-soft text-brand-strong grid size-10 place-items-center rounded-xl">
          <Icon name="calendar" />
        </span>
        <span className="text-left">
          <span className="block text-[0.8rem] font-black tracking-wide uppercase">{title}</span>
          <span className="text-foreground flex items-center gap-1 text-sm font-extrabold">
            {label}
            <Icon className="size-3" name="arrow-down" />
          </span>
        </span>
      </button>
      {open ? (
        <div
          aria-label="Escolher intervalo de datas"
          className="date-calendar period-picker__panel"
          id={panelId}
          role="dialog"
        >
          <div className="period-picker__summary">
            <span>
              <small>Início</small>
              <strong>{formatDatePtBr(from)}</strong>
            </span>
            <span>
              <small>Fim</small>
              <strong>{to ? formatDatePtBr(to) : "Escolha o fim"}</strong>
            </span>
          </div>
          <span className="date-calendar__header">
            <button aria-label="Mês anterior" onClick={() => moveMonth(-1)} type="button">
              <Icon className="size-4 rotate-90" name="arrow-down" />
            </button>
            <strong className="inline-block first-letter:uppercase">{monthTitle}</strong>
            <button aria-label="Próximo mês" onClick={() => moveMonth(1)} type="button">
              <Icon className="size-4 -rotate-90" name="arrow-down" />
            </button>
          </span>
          <CalendarGrid
            label={monthTitle}
            month={month}
            onPointerLeave={() => setHovered(null)}
            renderDay={(day) => {
              const iso = dayIso(day);
              const isEdge = iso === from || iso === rangeEnd;
              const inRange = iso > from && iso < rangeEnd;
              return (
                <button
                  aria-label={calendarDayLabel(iso)}
                  aria-selected={isEdge}
                  className={[inRange ? "is-in-range" : "", iso === today ? "is-today" : ""]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => choose(iso)}
                  onFocus={() => setHovered(iso)}
                  onPointerEnter={() => setHovered(iso)}
                  role="gridcell"
                  type="button"
                >
                  {day}
                </button>
              );
            }}
            year={year}
          />
          <div className="period-picker__actions">
            <button className="modal-cancel" onClick={() => setOpen(false)} type="button">
              Cancelar
            </button>
            <button className="modal-confirm" disabled={!to} onClick={apply} type="button">
              Aplicar
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
