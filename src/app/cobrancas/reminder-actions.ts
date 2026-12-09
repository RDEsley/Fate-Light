"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

const chargeIdSchema = z.string().uuid();

/**
 * Registra que o lembrete de uma cobrança pendente foi enviado pelo WhatsApp do usuário
 * (ADR-0037). Só marca a data: o envio em si acontece fora do sistema.
 */
export async function recordChargeReminder(
  chargeId: string,
): Promise<{ ok: true; remindedAt: string } | { ok: false; message: string }> {
  const id = chargeIdSchema.safeParse(chargeId);
  if (!id.success) return { message: "Cobrança inválida.", ok: false };

  const context = await requireWorkspaceContext();
  if (context.guest) {
    return { message: "No modo visitante o envio não fica registrado.", ok: false };
  }

  const remindedAt = new Date().toISOString();
  const { data, error } = await context.supabase
    .from("charges")
    .update({ reminded_at: remindedAt })
    .eq("id", id.data)
    .eq("workspace_id", context.workspaceId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error || !data) {
    return { message: "Não foi possível registrar o envio do lembrete.", ok: false };
  }

  revalidatePath("/cobrancas");
  revalidatePath("/clientes/[clientId]", "page");
  return { ok: true, remindedAt };
}
