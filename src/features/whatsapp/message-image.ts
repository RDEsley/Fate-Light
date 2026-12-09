import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";

type WorkspaceContext = Awaited<ReturnType<typeof requireWorkspaceContext>>;

/** Imagem da cobrança manual: a do sistema, uma enviada pelo usuário ou nenhuma. */
export const messageImageModes = ["default", "custom", "none"] as const;
export type MessageImageMode = (typeof messageImageModes)[number];

/** Imagem padrão, servida pelo próprio app. */
export const defaultMessageImage = "/whatsapp/cabecalho-cobranca.png";

export const messageImageBucket = "message-images";
export const maxMessageImageBytes = 2 * 1024 * 1024;

/** Um objeto por workspace, substituído a cada envio. */
export function messageImageObjectPath(workspaceId: string) {
  return `${workspaceId}/whatsapp-header`;
}

export function parseMessageImageMode(value: unknown): MessageImageMode {
  return messageImageModes.find((mode) => mode === value) ?? "default";
}

/**
 * Endereço da imagem para a prévia e o envio. A enviada sai por URL assinada de curta duração,
 * gerada a cada leitura e nunca persistida; se a assinatura falhar, a mensagem segue sem imagem.
 */
export async function resolveMessageImage(context: WorkspaceContext, mode: MessageImageMode) {
  if (mode === "none") return null;
  if (mode === "default") return defaultMessageImage;
  // No modo visitante não há arquivo enviado nem Storage para assinar.
  if (context.guest) return null;
  const { data, error } = await context.supabase.storage
    .from(messageImageBucket)
    .createSignedUrl(messageImageObjectPath(context.workspaceId), 60 * 15);
  return error || !data?.signedUrl ? null : data.signedUrl;
}
