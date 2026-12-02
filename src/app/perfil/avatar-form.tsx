"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { FileField } from "@/components/ui/file-field";
import { Form } from "@/components/ui/form";
import { maxAvatarBytes } from "@/features/profile/avatar";
import { initialActionState } from "@/lib/forms/action-state";

import { removeAvatar, uploadAvatar } from "./avatar-actions";

/** Troca e remoção da foto de perfil; a prévia fica no cabeçalho do perfil. */
export function AvatarForm({ hasAvatar }: { hasAvatar: boolean }) {
  const [uploadState, uploadAction] = useActionState(uploadAvatar, initialActionState);
  const [removeState, removeAction] = useActionState(removeAvatar, initialActionState);

  return (
    <div className="avatar-form">
      <Form action={uploadAction} className="avatar-form__upload" state={uploadState}>
        <FileField
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          hint="JPG, PNG ou WebP de até 2 MB. Só você vê a foto."
          label="Foto de perfil"
          maxBytes={maxAvatarBytes}
          name="avatar"
          tooLargeMessage="A foto precisa ter até 2 MB."
        />
        <SubmitButton idleLabel="Trocar foto" pendingLabel="Enviando…" />
      </Form>
      {hasAvatar ? (
        <Form action={removeAction} state={removeState}>
          <SubmitButton idleLabel="Remover foto" pendingLabel="Removendo…" variant="danger" />
        </Form>
      ) : null}
    </div>
  );
}
