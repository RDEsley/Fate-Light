"use client";

import { useActionState, useRef, type ChangeEvent, type FormEvent } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { FieldError } from "@/components/ui/field-error";
import { Form } from "@/components/ui/form";
import { maxAvatarBytes } from "@/features/profile/avatar";
import { initialActionState } from "@/lib/forms/action-state";
import { useFieldFeedback } from "@/components/ui/form-context";

import { removeAvatar, uploadAvatar } from "./avatar-actions";

const tooLargeMessage = "A foto precisa ter até 2 MB.";

/** Troca e remoção da foto: o botão abre a escolha do arquivo, e escolher já envia. */
export function AvatarForm({ hasAvatar }: { hasAvatar: boolean }) {
  const [uploadState, uploadAction] = useActionState(uploadAvatar, initialActionState);
  const [removeState, removeAction] = useActionState(removeAvatar, initialActionState);
  const inputRef = useRef<HTMLInputElement>(null);
  const picked = useRef(false);

  // Sem arquivo recém-escolhido, o envio vira o pedido para escolher um.
  function pickFirst(event: FormEvent<HTMLFormElement>) {
    if (picked.current) {
      picked.current = false;
      return;
    }
    event.preventDefault();
    const input = inputRef.current;
    if (!input) return;
    input.value = "";
    input.click();
  }

  function sendPicked(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    input.setCustomValidity(file && file.size > maxAvatarBytes ? tooLargeMessage : "");
    if (!file) return;
    picked.current = true;
    input.form?.requestSubmit();
  }

  return (
    <div className="avatar-form">
      <Form action={uploadAction} onSubmit={pickFirst} state={uploadState}>
        <input
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          aria-label="Foto de perfil"
          className="sr-only"
          name="avatar"
          onChange={sendPicked}
          ref={inputRef}
          tabIndex={-1}
          type="file"
        />
        <SubmitButton
          className="button--small"
          idleLabel={hasAvatar ? "Trocar foto" : "Adicionar foto"}
          pendingLabel="Enviando…"
          variant="secondary"
        />
        <AvatarError />
      </Form>
      {hasAvatar ? (
        <Form action={removeAction} state={removeState}>
          <SubmitButton
            className="button--small"
            idleLabel="Remover"
            pendingLabel="Removendo…"
            variant="danger"
          />
        </Form>
      ) : null}
    </div>
  );
}

function AvatarError() {
  const { error } = useFieldFeedback("avatar");
  return error ? <FieldError message={error} /> : null;
}
