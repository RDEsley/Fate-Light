"use client";

import { useEffect, useId, useRef, useState } from "react";

import { Field } from "./field";
import { useFieldFeedback } from "./form-context";

type IntegerFieldProps = {
  className?: string;
  defaultValue?: number | string | null;
  error?: string;
  hint?: string;
  label: string;
  max?: number;
  min?: number;
  name: string;
  onValueChange?: (value: string) => void;
  optional?: boolean;
  placeholder?: string;
  required?: boolean;
};

/** Inteiro digit-only: rejeita notação científica e letras. */
export function IntegerField({
  className,
  defaultValue = null,
  error,
  hint,
  label,
  max,
  min = 0,
  name,
  onValueChange,
  optional = false,
  placeholder,
  required = false,
}: IntegerFieldProps) {
  const id = useId();
  const inputId = `${id}-${name}`;
  const errorId = `${inputId}-error`;
  const feedback = useFieldFeedback(name, error);
  const initial =
    defaultValue === null || defaultValue === undefined || defaultValue === ""
      ? ""
      : String(Math.trunc(Number(defaultValue)));
  const [value, setValue] = useState(initial === "NaN" ? "" : initial);
  const inputRef = useRef<HTMLInputElement>(null);
  // Fora do intervalo vira erro no campo ao enviar, nunca ajuste silencioso. Ajustar a cada
  // tecla trocava 45 por 31 sem aviso e impedia digitar 30 num campo de mínimo 28: o "3"
  // já virava 28 antes do "0".
  const numeric = value === "" ? null : Number(value);
  const rangeMessage =
    numeric === null
      ? ""
      : max !== undefined && numeric > max
        ? `Use no máximo ${max}.`
        : min !== undefined && numeric < min
          ? `Use pelo menos ${min}.`
          : "";
  useEffect(() => {
    inputRef.current?.setCustomValidity(rangeMessage);
  }, [rangeMessage]);

  const update = (next: string) => {
    setValue(next);
    feedback.clear();
    onValueChange?.(next);
  };

  return (
    <Field
      className={className}
      error={feedback.error}
      errorId={errorId}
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
        id={inputId}
        inputMode="numeric"
        name={name}
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, "");
          if (!digits) {
            update("");
            return;
          }
          // Teto só de tamanho, para não aceitar um número absurdo de dígitos.
          update(String(Number.parseInt(digits.slice(0, 9), 10)));
        }}
        placeholder={placeholder}
        ref={inputRef}
        required={required && !optional}
        type="text"
        value={value}
      />
    </Field>
  );
}
