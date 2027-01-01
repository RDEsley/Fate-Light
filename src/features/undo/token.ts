import { z } from "zod";

/**
 * O que pode ser desfeito pelo aviso. Cada tipo tem um inverso exato em `undoChange`;
 * exclusões definitivas e baixas financeiras ficam de fora de propósito.
 */
export const undoKinds = [
  "alert",
  "catalog",
  "client",
  "client-status",
  "contact",
  "contract",
  "destination",
  "domain",
  "entity",
  "product",
  "product-skip",
  "report",
  "separation",
] as const;

export type UndoKind = (typeof undoKinds)[number];
export type UndoToken = { extra?: string; id: string; kind: UndoKind };

const tokenSchema = z.object({
  extra: z
    .string()
    .regex(/^[a-z0-9-]{1,20}$/)
    .optional(),
  id: z.string().uuid(),
  kind: z.enum(undoKinds),
});

/** `tipo.id` ou `tipo.id.extra`: curto o bastante para viajar na URL do aviso. */
export function undoToken(kind: UndoKind, id: string, extra?: string): string {
  return extra ? `${kind}.${id}.${extra}` : `${kind}.${id}`;
}

export function parseUndoToken(raw: unknown): UndoToken | null {
  if (typeof raw !== "string" || raw.length > 80) return null;
  const [kind, id, extra, ...rest] = raw.split(".");
  if (rest.length) return null;
  const parsed = tokenSchema.safeParse({ extra, id, kind });
  return parsed.success ? parsed.data : null;
}
