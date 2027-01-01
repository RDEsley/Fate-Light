"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { formatDatePtBr, parseDatePtBr } from "@/features/mvp/format";

import { CalendarGrid, calendarDayLabel } from "./calendar-grid";
import { classNames, Field } from "./field";
import { useFieldFeedback } from "./form-context";
import { Icon } from "./icon";
import { SelectField } from "./select-field";
import { scrollPopoverIntoView } from "./disclosure-auto-scroll";
import { useWorkspaceTimeZone, workspaceToday } from "./workspace-time-zone";

/** Empresa, marca ou projeto sob um cliente (ADR-0020). Sempre um vínculo opcional. */
export type ClientEntityOption = {
  clientId: string;
  id: string;
  name: string;
  typeLabel: string;
};

/**
 * Escolha da empresa/marca dentro do cliente já selecionado. O campo só aparece quando
 * há algo a escolher: oferecer um seletor vazio em cliente sem empresa cadastrada só
 * acrescenta ruído ao formulário.
 */
export function EntitySelect({
  className,
  clientId,
  defaultValue = "",
  entities,
  error,
  label = "Empresa ou marca",
  name = "clientEntityId",
}: {
  className?: string;
  clientId: string | null;
  defaultValue?: string;
  entities: ClientEntityOption[];
  error?: string;
  label?: string;
  name?: string;
}) {
  const available = useMemo(
    () => entities.filter((entity) => entity.clientId === clientId),
    [clientId, entities],
  );

  if (!clientId || !available.length) return <input name={name} type="hidden" value="" />;

  const selected = available.some((entity) => entity.id === defaultValue) ? defaultValue : "";
  return (
    // Remonta ao trocar de cliente: a lista muda e o valor anterior deixa de existir.
    <SelectField
      className={className}
      defaultValue={selected}
      error={error}
      key={clientId}
      label={label}
      name={name}
      optional
      options={[
        {
          description: "Sem separar por empresa, marca ou projeto",
          label: "Geral / sem empresa",
          value: "",
        },
        ...available.map((entity) => ({
          description: entity.typeLabel,
          label: entity.name,
          value: entity.id,
        })),
      ]}
      placeholder="Geral / sem empresa"
    />
  );
}

export type ClientOption = {
  email?: string | null;
  id: string;
  name: string;
  status: string;
  tradeName?: string | null;
};

type ClientFilter = "active" | "all" | "inactive";

const statusLabels: Record<string, string> = {
  active: "Ativo",
  archived: "Arquivado",
  blacklist: "Lista negra",
  budget: "Orçamento",
  inactive: "Inativo",
  pending: "Pendente",
};

export function ClientCombobox({
  className,
  clients,
  defaultFilter = "active",
  defaultValue = "",
  error,
  hint,
  label = "Cliente",
  name = "clientId",
  onSelect,
  optional = false,
}: {
  className?: string;
  clients: ClientOption[];
  defaultFilter?: ClientFilter;
  defaultValue?: string;
  error?: string;
  hint?: string;
  label?: string;
  name?: string;
  onSelect?: (client: ClientOption | null) => void;
  optional?: boolean;
}) {
  const listId = useId();
  const errorId = `${listId}-error`;
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const feedback = useFieldFeedback(name, error);
  const initial = clients.find((client) => client.id === defaultValue);
  const [filter, setFilter] = useState<ClientFilter>(defaultFilter);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(initial?.name ?? "");
  const [selectedId, setSelectedId] = useState(defaultValue);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const closeWhenOutside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    // `focusin` cobre a saída por Tab: sem ele a lista ficava aberta sobre o campo seguinte.
    document.addEventListener("pointerdown", closeWhenOutside);
    document.addEventListener("focusin", closeWhenOutside);
    return () => {
      document.removeEventListener("pointerdown", closeWhenOutside);
      document.removeEventListener("focusin", closeWhenOutside);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    scrollPopoverIntoView(
      rootRef.current?.querySelector<HTMLElement>(".client-combobox__popover") ?? null,
    );
  }, [open]);

  // A obrigatoriedade mora no campo visível, não no `hidden`: input oculto fica fora da
  // validação de restrições do HTML, então `required` ali não impedia nada e o envio sem
  // cliente escolhido só era barrado no servidor, com o formulário inteiro perdido.
  useEffect(() => {
    searchRef.current?.setCustomValidity(
      optional || selectedId ? "" : "Escolha um cliente da lista.",
    );
  }, [optional, selectedId]);

  const visibleClients = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("pt-BR");
    return clients
      .filter((client) => filter === "all" || client.status === filter)
      .filter(
        (client) =>
          !normalized ||
          client.name.toLocaleLowerCase("pt-BR").includes(normalized) ||
          client.tradeName?.toLocaleLowerCase("pt-BR").includes(normalized),
      )
      .slice(0, 60);
  }, [clients, filter, query]);

  // Nomes iguais são comuns (duas filiais, dois "Studio X"). Quando isso acontece, o
  // rótulo secundário deixa de ser opcional: é o único jeito de saber quem é quem.
  const duplicatedNames = useMemo(() => {
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const client of clients) {
      const key = client.name.toLocaleLowerCase("pt-BR");
      if (seen.has(key)) repeated.add(key);
      seen.add(key);
    }
    return repeated;
  }, [clients]);

  const describe = (client: ClientOption) => {
    const status = statusLabels[client.status] ?? "Inativo";
    const detail = client.tradeName || client.email;
    if (detail) return `${status} · ${detail}`;
    if (duplicatedNames.has(client.name.toLocaleLowerCase("pt-BR"))) {
      return `${status} · sem dado para diferenciar (código ${client.id.slice(0, 8)})`;
    }
    return status;
  };

  const selectClient = (client: ClientOption) => {
    setQuery(client.name);
    setSelectedId(client.id);
    setOpen(false);
    feedback.clear();
    onSelect?.(client);
  };

  const highlighted = Math.min(activeIndex, Math.max(visibleClients.length - 1, 0));

  return (
    <Field
      className={classNames("client-combobox", className)}
      error={feedback.error}
      errorId={errorId}
      hint={hint}
      htmlFor={`${listId}-search`}
      label={label}
      optional={optional}
      ref={rootRef}
    >
      <input name={name} type="hidden" value={selectedId} />
      <div className="client-combobox__control">
        <Icon className="text-muted size-4" name="search" />
        <input
          aria-autocomplete="list"
          aria-controls={listId}
          aria-describedby={feedback.error ? errorId : undefined}
          aria-expanded={open}
          aria-invalid={feedback.error ? true : undefined}
          autoComplete="off"
          data-field={name}
          id={`${listId}-search`}
          ref={searchRef}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelectedId("");
            setActiveIndex(0);
            setOpen(true);
            feedback.clear();
            if (selectedId) onSelect?.(null);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              const step = event.key === "ArrowDown" ? 1 : -1;
              const last = Math.max(visibleClients.length - 1, 0);
              setActiveIndex(Math.min(Math.max(highlighted + step, 0), last));
            }
            if (event.key === "Enter" && open && visibleClients[highlighted]) {
              event.preventDefault();
              selectClient(visibleClients[highlighted]);
            }
          }}
          placeholder="Digite para buscar..."
          role="combobox"
          type="text"
          value={query}
        />
        {selectedId ? <Icon className="text-positive size-4" name="check" /> : null}
      </div>
      {open ? (
        <div className="client-combobox__popover">
          <div aria-label="Filtrar clientes por status" className="client-combobox__filters">
            {(
              [
                ["active", "Ativos"],
                ["inactive", "Inativos"],
                ["all", "Todos"],
              ] as const
            ).map(([value, text]) => (
              <button
                aria-pressed={filter === value}
                key={value}
                onClick={() => {
                  setFilter(value);
                  setActiveIndex(0);
                }}
                type="button"
              >
                {text}
              </button>
            ))}
          </div>
          <div className="client-combobox__list" id={listId} role="listbox">
            {optional ? (
              <button
                aria-selected={selectedId === ""}
                className="client-combobox__option"
                onClick={() => {
                  setQuery("");
                  setSelectedId("");
                  setOpen(false);
                  feedback.clear();
                  onSelect?.(null);
                }}
                role="option"
                type="button"
              >
                <span className="client-combobox__avatar">—</span>
                <span>Sem vínculo com cliente</span>
              </button>
            ) : null}
            {visibleClients.map((client, index) => (
              <button
                aria-selected={selectedId === client.id}
                className="client-combobox__option"
                data-active={index === highlighted ? "true" : undefined}
                key={client.id}
                onClick={() => selectClient(client)}
                onPointerEnter={() => setActiveIndex(index)}
                role="option"
                type="button"
              >
                <span className="client-combobox__avatar">{client.name.slice(0, 1)}</span>
                <span className="min-w-0 flex-1 text-left">
                  <strong className="block truncate">{client.name}</strong>
                  <small className="block truncate">{describe(client)}</small>
                </span>
              </button>
            ))}
            {!visibleClients.length ? (
              <p className="text-muted px-3 py-5 text-center text-sm">Nenhum cliente encontrado.</p>
            ) : null}
          </div>
          {visibleClients.length === 60 ? (
            <p className="text-muted border-t px-3 py-2 text-xs">
              Continue digitando para refinar os resultados.
            </p>
          ) : null}
        </div>
      ) : null}
    </Field>
  );
}

/**
 * Ao fechar o calendário com o foco dentro dele (Escape ou dia escolhido), o foco volta
 * ao campo. Sem isso o botão do dia sumia com o foco e quem usa teclado caía no topo.
 */
function returnFocusToInput(
  root: HTMLElement | null,
  input: HTMLInputElement | null,
  skipReopen: { current: boolean },
) {
  const active = document.activeElement;
  if (!root || !input || !active || active === input || !root.contains(active)) return;
  skipReopen.current = true;
  input.focus();
}

/** Folga entre o calendário e o campo, e entre ele e a borda da tela. */
const calendarGap = 6;

/** Abre o calendário na camada do topo, abaixo do campo ou acima quando não cabe. */
function floatOverModal(calendar: HTMLElement, anchor: HTMLElement | null) {
  calendar.setAttribute("popover", "manual");
  calendar.showPopover();
  const place = () => {
    const field = anchor?.getBoundingClientRect();
    if (!field) return;
    // Medida de layout: a animação de abertura escala o painel e enganaria o retângulo na tela.
    const { offsetHeight: height, offsetWidth: width } = calendar;
    const fitsBelow = field.bottom + calendarGap + height <= window.innerHeight - calendarGap;
    const top = fitsBelow ? field.bottom + calendarGap : field.top - calendarGap - height;
    const maxTop = window.innerHeight - height - calendarGap;
    const maxLeft = window.innerWidth - width - calendarGap;
    calendar.style.top = `${Math.max(calendarGap, Math.min(top, maxTop))}px`;
    calendar.style.left = `${Math.max(calendarGap, Math.min(field.left, maxLeft))}px`;
  };
  place();
  window.addEventListener("resize", place);
  window.addEventListener("scroll", place, true);
  // Um mês de seis semanas é mais alto que um de cinco: reposiciona ao navegar.
  const resized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
  resized?.observe(calendar);
  return () => {
    resized?.disconnect();
    window.removeEventListener("resize", place);
    window.removeEventListener("scroll", place, true);
  };
}

const invalidDateMessage = "Informe uma data válida no formato DD/MM/AAAA.";

export function DateField({
  className,
  defaultValue,
  disabled = false,
  disabledPlaceholder,
  error,
  hint,
  label,
  name,
  onValueChange,
  optional = false,
  required = false,
}: {
  className?: string;
  defaultValue?: string;
  /**
   * Desligado não envia data nem é obrigatório; o que já foi digitado fica guardado para quando
   * o campo voltar.
   */
  disabled?: boolean;
  /** Texto no lugar da data enquanto o campo está desligado. */
  disabledPlaceholder?: string;
  error?: string;
  hint?: string;
  label: string;
  name: string;
  onValueChange?: (isoDate: string) => void;
  optional?: boolean;
  required?: boolean;
}) {
  const calendarId = useId();
  const errorId = `${calendarId}-error`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const calendarRef = useRef<HTMLSpanElement>(null);
  // Devolver o foco ao campo dispara onFocus; sem esta trava o calendário reabria na hora.
  const skipReopenRef = useRef(false);
  const feedback = useFieldFeedback(name, error);
  const initialValue = defaultValue ?? "";
  const [dateValue, setDateValue] = useState(initialValue);
  const [displayValue, setDisplayValue] = useState(
    initialValue ? formatDatePtBr(initialValue) : "",
  );
  const [open, setOpen] = useState(false);
  const timeZone = useWorkspaceTimeZone();
  const [monthCursor, setMonthCursor] = useState(
    () => `${(initialValue || workspaceToday(timeZone)).slice(0, 7)}-01`,
  );

  const commitDate = (iso: string) => {
    setDateValue(iso);
    feedback.clear();
    onValueChange?.(iso);
  };

  useEffect(() => {
    const closeWhenOutside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeWhenOutside);
    document.addEventListener("focusin", closeWhenOutside);
    return () => {
      document.removeEventListener("pointerdown", closeWhenOutside);
      document.removeEventListener("focusin", closeWhenOutside);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Na janela e na captura: chega antes do modal, e o primeiro Esc fecha só o calendário.
      event.stopPropagation();
      returnFocusToInput(rootRef.current, inputRef.current, skipReopenRef);
      setOpen(false);
    };
    window.addEventListener("keydown", closeWithEscape, true);
    return () => window.removeEventListener("keydown", closeWithEscape, true);
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const calendar = calendarRef.current;
    if (!calendar) return;
    // No modal o painel rola e cortaria o calendário: ali ele vai para a camada do topo do
    // navegador, sobreposto, e acompanha o campo. Fora do modal segue preso ao campo.
    if (rootRef.current?.closest(".modal-panel") && "showPopover" in calendar) {
      return floatOverModal(calendar, inputRef.current);
    }
    scrollPopoverIntoView(calendar);
  }, [open]);

  // A restrição acompanha o estado, não o evento de digitação: escolher um dia no
  // calendário depois de digitar uma data incompleta precisa limpar o bloqueio, e ele
  // ficava preso no campo impedindo o envio mesmo com a data já válida.
  useEffect(() => {
    inputRef.current?.setCustomValidity(displayValue && !dateValue ? invalidDateMessage : "");
  }, [dateValue, displayValue]);

  const [year, month] = monthCursor.split("-").map(Number);
  const monthTitle = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    timeZone: "UTC",
    year: "numeric",
  }).format(new Date(`${monthCursor}T00:00:00.000Z`));
  // Usado só com o calendário aberto; "hoje" é o da empresa, como no servidor.
  const today = open ? workspaceToday(timeZone) : "";
  const dayIso = (day: number) =>
    `${year.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;

  const moveMonth = (offset: number) => {
    const next = new Date(Date.UTC(year, month - 1 + offset, 1));
    setMonthCursor(next.toISOString().slice(0, 10));
  };

  const chooseDate = (iso: string) => {
    commitDate(iso);
    setDisplayValue(formatDatePtBr(iso));
    setMonthCursor(`${iso.slice(0, 7)}-01`);
    returnFocusToInput(rootRef.current, inputRef.current, skipReopenRef);
    setOpen(false);
  };

  return (
    <Field
      className={classNames("date-field-root", className)}
      error={feedback.error}
      errorId={errorId}
      hint={hint}
      htmlFor={`${calendarId}-input`}
      label={label}
      optional={optional}
      ref={rootRef}
    >
      <span className="date-field">
        {disabled ? null : <input name={name} type="hidden" value={dateValue} />}
        <input
          aria-controls={calendarId}
          aria-describedby={feedback.error ? errorId : undefined}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-invalid={feedback.error ? true : undefined}
          autoComplete="off"
          data-field={name}
          data-required-message="Informe a data."
          disabled={disabled}
          id={`${calendarId}-input`}
          inputMode="numeric"
          maxLength={10}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, "").slice(0, 8);
            const masked = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)]
              .filter(Boolean)
              .join("/");
            const parsed = parseDatePtBr(masked);
            setDisplayValue(masked);
            commitDate(parsed ?? "");
            if (parsed) setMonthCursor(`${parsed.slice(0, 7)}-01`);
          }}
          // Com o foco já no campo (depois de escolher um dia), o clique reabre o calendário.
          onClick={() => setOpen(true)}
          onFocus={() => {
            if (skipReopenRef.current) {
              skipReopenRef.current = false;
              return;
            }
            setOpen(true);
          }}
          placeholder={disabled ? (disabledPlaceholder ?? "DD/MM/AAAA") : "DD/MM/AAAA"}
          ref={inputRef}
          required={required && !disabled}
          role="combobox"
          type="text"
          value={disabled ? "" : displayValue}
        />
        <Icon className="date-field__icon pointer-events-none size-4" name="calendar" />
      </span>
      {open && !disabled ? (
        <span
          aria-label={`Escolher ${label.toLocaleLowerCase("pt-BR")}`}
          className="date-calendar"
          id={calendarId}
          ref={calendarRef}
          role="dialog"
        >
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
            renderDay={(day) => (
              <button
                aria-label={calendarDayLabel(dayIso(day))}
                aria-selected={dateValue === dayIso(day)}
                className={today === dayIso(day) ? "is-today" : undefined}
                onClick={() => chooseDate(dayIso(day))}
                role="gridcell"
                type="button"
              >
                {day}
              </button>
            )}
            year={year}
          />
          <button className="date-calendar__today" onClick={() => chooseDate(today)} type="button">
            Hoje
          </button>
        </span>
      ) : null}
    </Field>
  );
}
