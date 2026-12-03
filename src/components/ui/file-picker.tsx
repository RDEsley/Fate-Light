"use client";

import { useEffect, useRef, useState, type ChangeEvent, type InputHTMLAttributes } from "react";

/**
 * Seletor de arquivo em português. O botão nativo traz o texto do navegador ("Choose File"),
 * então o `<input>` fica invisível por cima do campo e continua sendo o controle real: recebe
 * o foco, abre o seletor e vai no envio do formulário.
 */
export function FilePicker({
  className,
  id,
  onChange,
  ...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { id: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");

  // O formulário limpa o arquivo ao ser reiniciado; o nome exibido acompanha.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const clear = () => setFileName("");
    form.addEventListener("reset", clear);
    return () => form.removeEventListener("reset", clear);
  }, []);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    setFileName(event.target.files?.[0]?.name ?? "");
    onChange?.(event);
  }

  return (
    <label className={["file-picker", className].filter(Boolean).join(" ")} htmlFor={id}>
      <input
        {...input}
        className="file-picker__input"
        id={id}
        onChange={handleChange}
        ref={inputRef}
        type="file"
      />
      <span aria-hidden="true" className="file-picker__button">
        Escolher arquivo
      </span>
      <span aria-hidden="true" className="file-picker__name">
        {fileName || "Nenhum arquivo escolhido"}
      </span>
    </label>
  );
}
