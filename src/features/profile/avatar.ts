/** Teto do bucket `profile-avatars` (ADR-0003). */
export const maxAvatarBytes = 2 * 1024 * 1024;

/** Caminho fixo: uma foto por usuário, substituída a cada envio. */
export function avatarObjectPath(userId: string) {
  return `${userId}/avatar`;
}

const acceptedTypes = {
  "image/jpeg": {
    extensions: ["jpg", "jpeg"],
    matches: (bytes: Uint8Array) =>
      bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  },
  "image/png": {
    extensions: ["png"],
    matches: (bytes: Uint8Array) =>
      bytes.length >= 8 &&
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
        (value, index) => bytes[index] === value,
      ),
  },
  "image/webp": {
    extensions: ["webp"],
    matches: (bytes: Uint8Array) =>
      bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP",
  },
} as const;

export type AvatarInspection = { ok: true } | { code: "empty" | "size" | "type"; ok: false };

/** Confere tamanho, tipo declarado, extensão e assinatura real do arquivo. */
export async function inspectAvatar(file: File): Promise<AvatarInspection> {
  if (file.size === 0) return { code: "empty", ok: false };
  if (file.size > maxAvatarBytes) return { code: "size", ok: false };

  const type = acceptedTypes[file.type as keyof typeof acceptedTypes];
  const extension = file.name.split(".").pop()?.toLocaleLowerCase("en-US") ?? "";
  if (!type || !type.extensions.some((accepted) => accepted === extension)) {
    return { code: "type", ok: false };
  }

  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  return type.matches(bytes) ? { ok: true } : { code: "type", ok: false };
}
