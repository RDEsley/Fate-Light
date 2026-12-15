"use client";

import { useState, type ComponentPropsWithoutRef } from "react";

type SearchInputProps = Omit<ComponentPropsWithoutRef<"input">, "readOnly" | "type">;

/**
 * Campo de busca que gerenciador de senha não preenche. `autocomplete="off"` e os atributos de
 * opt-out cobrem navegador, 1Password, LastPass e Bitwarden, mas o Kaspersky ignora todos e
 * preenchia a busca com o e-mail da conta. Gerenciadores não preenchem campo somente leitura:
 * o campo nasce assim e libera no primeiro toque, clique, foco ou tecla, antes de a pessoa
 * digitar. Bloquear "@" não resolveria (o preenchimento não passa pelo teclado) e impediria
 * buscar por e-mail.
 */
export function SearchInput({ onFocus, onKeyDown, onPointerDown, ...props }: SearchInputProps) {
  const [locked, setLocked] = useState(true);
  const unlock = () => setLocked(false);

  return (
    <input
      autoComplete="off"
      autoCorrect="off"
      data-1p-ignore=""
      data-bwignore=""
      data-form-type="other"
      data-lpignore="true"
      enterKeyHint="search"
      spellCheck={false}
      {...props}
      onFocus={(event) => {
        unlock();
        onFocus?.(event);
      }}
      onKeyDown={(event) => {
        unlock();
        onKeyDown?.(event);
      }}
      onPointerDown={(event) => {
        unlock();
        onPointerDown?.(event);
      }}
      readOnly={locked}
      type="search"
    />
  );
}
