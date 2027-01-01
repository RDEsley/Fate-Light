"use client";

import { useId, useState } from "react";

import {
  appendDigit,
  centsToCanonical,
  centsToDisplay,
  editedTextToCents,
  parseMoneyInputToCents,
  persistedToCents,
  removeLastDigit,
} from "@/features/mvp/money";

import { Field } from "./field";
import { useFieldFeedback } from "./form-context";

type MoneyFieldProps = {
  /** Valor controlado, em centavos, para quem rearranja os campos entre si. */
  cents?: number | null;
  className?: string;
  defaultValue?: number | string | null;
  error?: string;
  help?: string;
  hint?: string;
  label: string;
  name: string;
  onCentsChange?: (cents: number | null) => void;
  optional?: boolean;
  placeholder?: string;
  required?: boolean;
};

/**
 * Entrada monetária estilo app bancário: dígitos deslocam centavos.
 * O campo visível é mascarado; o hidden envia decimal canônico ("1234.56").
 */
export function MoneyField({
  cents: controlled,
  className,
  defaultValue = null,
  error,
  help,
  hint,
  label,
  name,
  onCentsChange,
  optional = false,
  placeholder = "R$ 0,00",
  required = false,
}: MoneyFieldProps) {
  const generatedId = useId();
  const inputId = `${generatedId}-${name}`;
  const errorId = `${inputId}-error`;
  const feedback = useFieldFeedback(name, error);
  const [own, setCents] = useState<number | null>(() => persistedToCents(defaultValue));
  const cents = controlled === undefined ? own : controlled;

  const setValue = (next: number | null) => {
    setCents(next);
    feedback.clear();
    onCentsChange?.(next);
  };

  return (
    <Field
      className={className}
      error={feedback.error}
      errorId={errorId}
      help={help}
      hint={hint}
      htmlFor={inputId}
      label={label}
      optional={optional}
    >
      <input
        aria-describedby={feedback.error ? errorId : undefined}
        aria-invalid={feedback.error ? true : undefined}
        aria-label={label}
        autoComplete="off"
        data-field={name}
        id={inputId}
        inputMode="numeric"
        onChange={(event) => {
          // Teclado de celular não informa a tecla em keyDown: a digitação chega aqui já dentro do
          // texto formatado ("R$ 0,01" + "2"), que lido como valor pronto descartaria o dígito.
          const { data, inputType = "" } = event.nativeEvent as InputEvent;
          if (inputType.startsWith("delete")) {
            setValue(editedTextToCents(event.target.value, true));
          } else if (inputType.startsWith("insert") && data && data.length === 1) {
            setValue(editedTextToCents(event.target.value, false));
          } else {
            // Preenchimento automático e sugestão do teclado trazem o valor inteiro.
            setValue(parseMoneyInputToCents(data || event.target.value));
          }
        }}
        onKeyDown={(event) => {
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          const { key } = event;
          const { selectionEnd, selectionStart } = event.currentTarget;
          // Com texto selecionado, digitar ou apagar age sobre a seleção, no onChange.
          if (selectionStart !== selectionEnd && (key === "Backspace" || /^\d$/.test(key))) return;
          if (key === "Backspace") {
            event.preventDefault();
            setValue(removeLastDigit(cents));
            return;
          }
          if (key === "Delete") {
            event.preventDefault();
            setValue(null);
            return;
          }
          if (/^\d$/.test(key)) {
            event.preventDefault();
            setValue(appendDigit(cents, key));
            return;
          }
          // Bloqueia letras e símbolos; setas/tab/enter seguem o padrão do browser.
          if (key.length === 1) event.preventDefault();
        }}
        onPaste={(event) => {
          // O colado substitui o valor: somado ao texto atual, viraria outro número.
          event.preventDefault();
          const pasted = event.clipboardData.getData("text");
          if (/\d/.test(pasted)) setValue(parseMoneyInputToCents(pasted));
        }}
        placeholder={placeholder}
        required={required && !optional}
        type="text"
        value={centsToDisplay(cents)}
      />
      <input name={name} type="hidden" value={centsToCanonical(cents)} />
    </Field>
  );
}
