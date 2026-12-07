import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { getServerEnvironment } from "@/config/env/server";
import { sendTemplateMessage } from "@/features/whatsapp/cloud-api";
import { runReminders } from "@/features/whatsapp/run-reminders";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Nenhum lote novo é reservado depois disto. O que já foi reservado termina: no pior caso,
 * cinco rodadas de envios com 15 s de espera cada, bem dentro do limite da função.
 */
const CLAIM_BUDGET_MS = 180_000;

function isAuthorized(header: string | null, secret: string) {
  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const received = Buffer.from(header ?? "", "utf8");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/** Chamado pelo Vercel Cron uma vez por dia (vercel.json). ADR-0024 e ADR-0028. */
export async function GET(request: Request) {
  const startedAt = Date.now();
  const { CRON_SECRET } = getServerEnvironment();
  if (!CRON_SECRET) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }
  if (!isAuthorized(request.headers.get("authorization"), CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createAdminSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }

  // A retenção de 30 dias do assistente não pode depender de alguém usar o assistente. Uma
  // falha aqui não impede os lembretes; ela volta a ser tentada no dia seguinte.
  const { error: purgeError } = await supabase.rpc("purge_expired_agent_data");
  // Débito automático (ADR-0036): é o mesmo agendamento diário, e uma falha aqui também não
  // pode segurar os lembretes.
  const { data: autoPaid, error: autoPayError } = await supabase.rpc("settle_due_auto_expenses");

  try {
    const summary = await runReminders({
      claim: async (limit) => {
        const { data, error } = await supabase.rpc("claim_whatsapp_reminders", {
          p_limit: limit,
        });
        if (error) throw new Error("claim_failed");
        return data ?? [];
      },
      deadline: startedAt + CLAIM_BUDGET_MS,
      markDispatch: async (deliveryIds) => {
        const { error } = await supabase.rpc("mark_whatsapp_dispatch", {
          p_delivery_ids: deliveryIds,
        });
        if (error) throw new Error("mark_failed");
      },
      record: async (deliveryId, messageId, sendError, retry) => {
        // Argumentos ausentes valem `null` na função: sucesso grava o id, falha grava o erro.
        const { error } = await supabase.rpc("record_whatsapp_send_result", {
          p_delivery_id: deliveryId,
          ...(retry ? {} : { p_retry: false }),
          ...(messageId ? { p_wa_message_id: messageId } : {}),
          ...(sendError ? { p_error_message: sendError } : {}),
        });
        if (error) throw new Error("record_failed");
      },
      send: (input) => sendTemplateMessage(input),
    });
    return NextResponse.json({
      ...summary,
      autoPaid: autoPayError ? null : autoPaid,
      purged: !purgeError,
    });
  } catch {
    return NextResponse.json({ error: "run_failed" }, { status: 500 });
  }
}
