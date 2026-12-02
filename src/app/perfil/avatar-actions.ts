"use server";

import { revalidatePath } from "next/cache";

import { avatarObjectPath, inspectAvatar } from "@/features/profile/avatar";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { actionError, type ActionState } from "@/lib/forms/action-state";

const bucketName = "profile-avatars";

const inspectionMessages = {
  empty: "Escolha uma imagem para a foto de perfil.",
  size: "A foto precisa ter até 2 MB.",
  type: "Use uma imagem JPG, PNG ou WebP.",
} as const;

/** Envia ou substitui a foto do próprio usuário; o caminho deriva só da sessão. */
export async function uploadAvatar(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const file = formData.get("avatar");
  if (!(file instanceof File)) {
    return actionError(inspectionMessages.empty, { avatar: inspectionMessages.empty });
  }

  const inspection = await inspectAvatar(file);
  if (!inspection.ok) {
    const message = inspectionMessages[inspection.code];
    return actionError(message, { avatar: message });
  }

  const { supabase, userId } = await requireWorkspaceContext();
  const { error } = await supabase.storage
    .from(bucketName)
    .upload(avatarObjectPath(userId), Buffer.from(await file.arrayBuffer()), {
      cacheControl: "60",
      contentType: file.type,
      upsert: true,
    });
  if (error) return actionError("Não foi possível salvar a foto agora.");

  revalidatePath("/perfil");
  return { message: "Foto de perfil atualizada.", status: "success" };
}

/** Remove a foto do próprio usuário; a interface volta às iniciais. */
export async function removeAvatar(): Promise<ActionState> {
  const { supabase, userId } = await requireWorkspaceContext();
  const { error } = await supabase.storage.from(bucketName).remove([avatarObjectPath(userId)]);
  if (error) return actionError("Não foi possível remover a foto agora.");

  revalidatePath("/perfil");
  return { message: "Foto de perfil removida.", status: "success" };
}
