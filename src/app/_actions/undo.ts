"use server";

import { revalidatePath } from "next/cache";

import { clientStatusValues } from "@/features/clients/status";
import { productStatuses } from "@/features/products/product";
import { parseUndoToken } from "@/features/undo/token";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

export type UndoResult = { href?: string; ok: true } | { message: string; ok: false };

const failure: UndoResult = {
  message: "Não foi possível desfazer. O registro pode ter mudado depois da ação.",
  ok: false,
};

/**
 * Desfaz a última ação reversível, a partir do token que ela deixou na URL do aviso.
 * Só existem aqui os inversos exatos de arquivar, inativar e cancelar: nada que mexa em
 * dinheiro já recebido ou crie e apague cobranças. Cada inverso confere o estado atual
 * (`archived_at` preenchido, status cancelado) para não sobrescrever uma mudança posterior.
 */
export async function undoChange(rawToken: string): Promise<UndoResult> {
  const token = parseUndoToken(rawToken);
  if (!token) return failure;

  const context = await requireWorkspaceContext();
  if (context.guest) return { message: "No modo visitante nada é alterado.", ok: false };
  const { supabase, workspaceId } = context;

  switch (token.kind) {
    case "alert": {
      const { data, error } = await supabase
        .from("manual_alerts")
        .update({ resolved_at: null, state: "open" })
        .eq("id", token.id)
        .eq("workspace_id", workspaceId)
        .eq("state", "resolved")
        .select("client_id")
        .maybeSingle();
      if (error || !data) return failure;
      revalidatePath("/alertas");
      revalidatePath("/dashboard");
      if (data.client_id) revalidatePath(`/clientes/${data.client_id}`);
      return { ok: true };
    }
    case "client": {
      const previous = clientStatusValues.find((status) => status === token.extra) ?? "inactive";
      const { data, error } = await supabase
        .from("clients")
        .update({ archived_at: null, commercial_status: previous })
        .eq("id", token.id)
        .eq("workspace_id", workspaceId)
        .not("archived_at", "is", null)
        .select("id")
        .maybeSingle();
      if (error || !data) return failure;
      revalidatePath("/clientes");
      revalidatePath(`/clientes/${token.id}`);
      revalidatePath("/dashboard");
      return { href: `/clientes/${token.id}`, ok: true };
    }
    case "client-status": {
      const previous = clientStatusValues.find((status) => status === token.extra);
      if (!previous) return failure;
      // Só desfaz se ninguém mudou o status depois: o cliente ainda precisa estar inativo.
      const { data, error } = await supabase
        .from("clients")
        .update({ commercial_status: previous })
        .eq("id", token.id)
        .eq("workspace_id", workspaceId)
        .eq("commercial_status", "inactive")
        .is("archived_at", null)
        .select("id")
        .maybeSingle();
      if (error || !data) return failure;
      revalidatePath("/clientes");
      revalidatePath(`/clientes/${token.id}`);
      revalidatePath("/dashboard");
      return { ok: true };
    }
    case "entity": {
      const { data, error } = await supabase
        .from("client_entities")
        .update({ archived_at: null, status: "active" })
        .eq("id", token.id)
        .eq("workspace_id", workspaceId)
        .not("archived_at", "is", null)
        .select("client_id")
        .maybeSingle();
      if (error || !data) return failure;
      revalidatePath(`/clientes/${data.client_id}`);
      revalidatePath(`/clientes/${data.client_id}/editar`);
      revalidatePath("/clientes");
      return { ok: true };
    }
    case "contact":
    case "contract": {
      const table = token.kind === "contact" ? "client_contacts" : "client_contracts";
      const { data, error } = await supabase
        .from(table)
        .update({ archived_at: null })
        .eq("id", token.id)
        .eq("workspace_id", workspaceId)
        .not("archived_at", "is", null)
        .select("client_id")
        .maybeSingle();
      if (error || !data) return failure;
      if (token.kind === "contract") {
        // Arquivar resolveu o lembrete de renovação; desfazer o devolve a Alertas.
        const { data: contract } = await supabase
          .from("client_contracts")
          .select("ends_on, reminder_alert_id")
          .eq("id", token.id)
          .eq("workspace_id", workspaceId)
          .maybeSingle();
        if (contract?.ends_on && contract.reminder_alert_id) {
          await supabase
            .from("manual_alerts")
            .update({ resolved_at: null, state: "open" })
            .eq("id", contract.reminder_alert_id)
            .eq("workspace_id", workspaceId);
          revalidatePath("/alertas");
        }
      }
      revalidatePath(`/clientes/${data.client_id}`);
      return { ok: true };
    }
    case "domain": {
      const { data, error } = await supabase
        .from("domains")
        .update({ status: "active" })
        .eq("id", token.id)
        .eq("workspace_id", workspaceId)
        .eq("status", "cancelled")
        .select("id")
        .maybeSingle();
      if (error || !data) return failure;
      revalidatePath("/dominios");
      revalidatePath("/dashboard");
      return { ok: true };
    }
    case "product": {
      const previous = productStatuses.find((status) => status.value === token.extra);
      if (!previous) return failure;
      const { data, error } = await supabase
        .from("own_products")
        .update({ status: previous.value })
        .eq("id", token.id)
        .eq("workspace_id", workspaceId)
        .select("id")
        .maybeSingle();
      if (error || !data) return failure;
      revalidatePath("/produtos");
      revalidatePath(`/produtos/${token.id}`);
      revalidatePath("/alertas");
      return { ok: true };
    }
    case "destination": {
      if (token.extra !== "active" && token.extra !== "inactive") return failure;
      // O token diz como ficou; desfazer volta ao contrário, se ninguém mudou depois.
      const active = token.extra === "active";
      const { data, error } = await supabase
        .from("money_destinations")
        .update({ active: !active })
        .eq("id", token.id)
        .eq("workspace_id", workspaceId)
        .eq("active", active)
        .select("id")
        .maybeSingle();
      if (error || !data) return failure;
      revalidatePath("/financeiro", "layout");
      return { ok: true };
    }
    case "separation": {
      const { data, error } = await supabase.rpc("undo_money_distribution", {
        p_distribution_id: token.id,
      });
      const reply = data as { status?: string } | null;
      if (error || reply?.status !== "undone") return failure;
      revalidatePath("/financeiro", "layout");
      return { ok: true };
    }
    case "product-skip": {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(token.extra ?? "")) return failure;
      const { error } = await supabase
        .from("own_product_skips")
        .delete()
        .eq("workspace_id", workspaceId)
        .eq("product_id", token.id)
        .eq("month", `${token.extra}-01`);
      if (error) return failure;
      revalidatePath(`/produtos/${token.id}`);
      revalidatePath("/alertas");
      return { ok: true };
    }
    case "report": {
      // Desfaz "marcar como enviado": volta para revisado e o lembrete do período reaparece.
      const { data, error } = await supabase
        .from("client_reports")
        .update({ sent_on: null, status: "reviewed" })
        .eq("id", token.id)
        .eq("workspace_id", workspaceId)
        .eq("status", "sent")
        .select("client_id")
        .maybeSingle();
      if (error || !data) return failure;
      revalidatePath("/relatorios");
      revalidatePath(`/relatorios/${token.id}`);
      revalidatePath(`/clientes/${data.client_id}`);
      revalidatePath("/alertas");
      return { ok: true };
    }
    case "catalog": {
      const { data, error } = await supabase
        .from("services")
        .update({ active: true })
        .eq("id", token.id)
        .eq("workspace_id", workspaceId)
        .eq("active", false)
        .select("id")
        .maybeSingle();
      if (error || !data) return failure;
      revalidatePath("/servicos");
      return { ok: true };
    }
  }
}
