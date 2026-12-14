"use client";

import { useFormStatus } from "react-dom";

type SubmitButtonProps = {
  className?: string;
  disabled?: boolean;
  /** Id do formulário, para o botão que fica fora dele no DOM (por exemplo, num portal). */
  form?: string;
  idleLabel: string;
  pendingLabel?: string;
  variant?: "danger" | "primary" | "secondary";
};

export function SubmitButton({
  className = "",
  disabled = false,
  form,
  idleLabel,
  pendingLabel = "Salvando…",
  variant = "primary",
}: SubmitButtonProps) {
  const { pending } = useFormStatus();

  return (
    <button
      aria-busy={pending || undefined}
      className={`button button--${variant} ${className}`}
      disabled={disabled || pending}
      form={form}
      type="submit"
    >
      {pending ? <span aria-hidden="true" className="button__spinner" /> : null}
      {pending ? pendingLabel : idleLabel}
    </button>
  );
}
