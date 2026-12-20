"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";

import { archiveExpenseCategory } from "@/app/_actions/mvp";
import { scrollPopoverIntoView } from "@/components/ui/disclosure-auto-scroll";
import { classNames, Field } from "@/components/ui/field";
import { useFieldFeedback } from "@/components/ui/form-context";
import { Icon } from "@/components/ui/icon";
import { pushToast } from "@/components/ui/toast-store";
import {
  expenseCategoryLabel,
  expenseCategoryNameMax,
  foldExpenseCategory,
  normalizeExpenseCategory,
  type ExpenseCategoryOption,
} from "@/features/mvp/expense-categories";

/** Primeira letra maiúscula enquanto se digita, como o servidor vai guardar (ADR-0034). */
function capitalize(text: string) {
  return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
}

/**
 * Categoria da despesa: escolhe uma opção ou digita uma nova. A nova entra na lista ao salvar
 * a despesa, e as criadas pelo usuário têm um "x" que as tira da lista sem mudar as despesas
 * que já as usam. O campo envia o texto visível; o servidor converte o rótulo padrão no código.
 */
export function ExpenseCategoryField({
  className,
  defaultValue = "other",
  error,
  hint = "Escolha uma da lista ou digite uma nova: ela fica salva para as próximas despesas.",
  label = "Categoria",
  name = "category",
  options: initialOptions,
}: {
  className?: string;
  defaultValue?: string;
  error?: string;
  hint?: string;
  label?: string;
  name?: string;
  options: ExpenseCategoryOption[];
}) {
  const listId = useId();
  const inputId = `${listId}-input`;
  const errorId = `${listId}-error`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const feedback = useFieldFeedback(name, error);
  // Guarda só o que foi removido aqui: as opções vêm sempre das props, então a categoria criada
  // ao salvar uma despesa aparece assim que a página revalida, sem recarregar.
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const options = useMemo(
    () => initialOptions.filter((option) => !option.id || !removedIds.includes(option.id)),
    [initialOptions, removedIds],
  );
  const [text, setText] = useState(() => expenseCategoryLabel(defaultValue));
  const [open, setOpen] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [pending, startTransition] = useTransition();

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

  // Dentro do modal de edição a lista passava da borda do painel: rola até ela caber à vista.
  useEffect(() => {
    if (!open) return;
    const popover = rootRef.current?.querySelector<HTMLElement>(".client-combobox__popover");
    if (!popover) return;
    // O painel do modal rola sozinho e corta a lista; a janela pode nem precisar rolar.
    if (popover.closest(".modal-panel")) {
      requestAnimationFrame(() => popover.scrollIntoView({ block: "nearest" }));
      return;
    }
    scrollPopoverIntoView(popover);
  }, [open]);

  const typed = text.replace(/\s+/g, " ").trim();
  const folded = foldExpenseCategory(typed);
  // Ao abrir pelo clique, a lista vem inteira; só filtra depois que a pessoa digita.
  const visible = useMemo(
    () =>
      filtering && folded
        ? options.filter((option) => foldExpenseCategory(option.label).includes(folded))
        : options,
    [filtering, folded, options],
  );
  const exact = options.some((option) => foldExpenseCategory(option.label) === folded);
  const canCreate = filtering && typed.length >= 2 && !exact;

  const choose = (value: string) => {
    setText(value);
    setFiltering(false);
    setOpen(false);
    feedback.clear();
    inputRef.current?.focus();
  };

  const remove = (option: ExpenseCategoryOption) => {
    if (!option.id) return;
    const id = option.id;
    startTransition(async () => {
      const result = await archiveExpenseCategory(id);
      if (!result.ok) {
        pushToast({
          message: result.message ?? "Não foi possível remover a categoria.",
          tone: "error",
        });
        return;
      }
      setRemovedIds((current) => [...current, id]);
      if (foldExpenseCategory(text) === foldExpenseCategory(option.label)) setText("");
      pushToast({
        message: `“${option.label}” saiu da lista. Despesas que já a usam não mudam.`,
        tone: "success",
      });
    });
  };

  const focusOption = (index: number) => {
    rootRef.current?.querySelectorAll<HTMLButtonElement>(".category-field__choice")[index]?.focus();
  };

  return (
    <Field
      className={classNames("client-combobox category-field", className)}
      error={feedback.error}
      errorId={errorId}
      hint={hint}
      htmlFor={inputId}
      label={label}
      ref={rootRef}
    >
      <div className="client-combobox__control">
        <Icon className="text-muted size-4" name="tag" />
        <input
          aria-controls={open ? listId : undefined}
          aria-describedby={feedback.error ? errorId : undefined}
          aria-invalid={feedback.error ? true : undefined}
          autoCapitalize="sentences"
          autoComplete="off"
          data-field={name}
          id={inputId}
          maxLength={expenseCategoryNameMax}
          name={name}
          onBlur={() => setText((current) => capitalize(current.replace(/\s+/g, " ").trim()))}
          onChange={(event) => {
            setText(capitalize(event.target.value.trimStart()));
            setFiltering(true);
            setOpen(true);
            feedback.clear();
          }}
          onClick={() => setOpen(true)}
          // Seleciona o que já está escrito: digitar substitui "Outros" sem apagar letra a letra.
          onFocus={(event) => event.target.select()}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              requestAnimationFrame(() => focusOption(0));
            }
            if (event.key === "Enter" && open) {
              // Enter confirma o que foi digitado em vez de enviar o formulário inteiro.
              event.preventDefault();
              const match = visible.find((option) => foldExpenseCategory(option.label) === folded);
              choose(match ? match.label : capitalize(typed));
            }
          }}
          placeholder="Escolha ou digite"
          ref={inputRef}
          required
          type="text"
          value={text}
        />
        <button
          aria-controls={open ? listId : undefined}
          aria-expanded={open}
          aria-label="Lista de categorias"
          className="category-field__toggle"
          onClick={() => {
            setFiltering(false);
            setOpen((current) => !current);
          }}
          tabIndex={-1}
          type="button"
        >
          <Icon className="size-4" name="chevron-down" />
        </button>
      </div>
      {open ? (
        <div className="client-combobox__popover">
          <ul aria-label="Categorias" className="client-combobox__list" id={listId}>
            {canCreate ? (
              <li className="category-field__item">
                <button
                  className="client-combobox__option category-field__choice"
                  onClick={() => choose(capitalize(typed))}
                  onKeyDown={(event) => event.key === "Escape" && choose(text)}
                  type="button"
                >
                  <Icon className="text-positive size-4" name="plus" />
                  <span className="min-w-0 flex-1 truncate text-left">
                    Criar “{normalizeExpenseCategory(typed)}”
                  </span>
                </button>
              </li>
            ) : null}
            {visible.map((option) => {
              const selected = foldExpenseCategory(option.label) === folded;
              return (
                <li className="category-field__item" key={option.value}>
                  <button
                    aria-pressed={selected}
                    className="client-combobox__option category-field__choice"
                    onClick={() => choose(option.label)}
                    type="button"
                  >
                    <span className="min-w-0 flex-1 truncate text-left">{option.label}</span>
                    {selected ? <Icon className="text-positive size-4" name="check" /> : null}
                  </button>
                  {option.id ? (
                    <button
                      aria-label={`Remover “${option.label}” da lista`}
                      className="category-field__remove"
                      disabled={pending}
                      onClick={() => remove(option)}
                      title="Remover da lista"
                      type="button"
                    >
                      <Icon className="size-4" name="x" />
                    </button>
                  ) : null}
                </li>
              );
            })}
            {!visible.length && !canCreate ? (
              <li className="text-muted px-3 py-4 text-center text-sm">
                Digite pelo menos 2 letras para criar uma categoria.
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </Field>
  );
}
