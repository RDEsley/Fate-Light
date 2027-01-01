import type { Metadata } from "next";
import Link from "next/link";

import { AccountShell } from "@/app/_components/account-shell";
import { MvpStatusMessage } from "@/app/_components/mvp-status-message";
import { Icon } from "@/components/ui/icon";
import { addDays, isoDateInTimeZone, isoDateOfInstant } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";
import type { ReconcilableCharge, SettledCharge } from "@/features/reconciliation/match";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { StatementReconciler } from "./statement-reconciler";

export const metadata: Metadata = { title: "Conciliar extrato" };

/**
 * Até onde a conciliação olha para trás. Os recebimentos desse período alimentam o aviso
 * de pagamento já registrado; entrada mais antiga que isso fica de fora em vez de arriscar
 * uma segunda baixa do mesmo dinheiro.
 */
const lookbackDays = 180;

type ClientNames = { name: string; tax_id: string | null; trade_name: string | null } | null;
type EntityNames = { display_name: string; legal_name: string | null } | null;

function payerNames(client: ClientNames, entity: EntityNames) {
  return [client?.name, client?.trade_name, entity?.display_name, entity?.legal_name].filter(
    (name): name is string => Boolean(name),
  );
}

export default async function ReconcileStatementPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const [{ status }, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const since = addDays(today, -lookbackDays);
  const columns =
    "id, client_id, description, due_date, gross_total, paid_at, clients(name, trade_name, tax_id), client_entities(display_name, legal_name)";

  const [pendingRows, paidRows] = await Promise.all([
    fetchAllRows((from, to) =>
      context.supabase
        .from("charges")
        .select(columns)
        .eq("workspace_id", context.workspaceId)
        .eq("status", "pending")
        .order("due_date")
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      context.supabase
        .from("charges")
        .select(columns)
        .eq("workspace_id", context.workspaceId)
        .eq("status", "paid")
        // Um dia de folga cobre o fuso: `paid_at` é instante, a janela é por data.
        .gte("paid_at", `${addDays(since, -1)}T00:00:00.000Z`)
        .order("paid_at")
        .order("id")
        .range(from, to),
    ),
  ]);

  const pending: ReconcilableCharge[] = pendingRows.data.flatMap((charge) => {
    const amountCents = persistedToCents(charge.gross_total);
    // Receita de produto próprio não tem cliente pagador para reconhecer no extrato.
    if (!amountCents || !charge.client_id) return [];
    return [
      {
        amountCents,
        clientId: charge.client_id,
        clientName: charge.clients?.name ?? "Cliente",
        description: charge.description,
        dueDate: charge.due_date,
        id: charge.id,
        payerNames: payerNames(charge.clients, charge.client_entities),
        taxId: charge.clients?.tax_id ?? null,
      },
    ];
  });
  const settled: SettledCharge[] = paidRows.data.flatMap((charge) => {
    const amountCents = persistedToCents(charge.gross_total);
    if (!amountCents || !charge.paid_at || !charge.client_id) return [];
    return [
      {
        amountCents,
        clientId: charge.client_id,
        clientName: charge.clients?.name ?? "Cliente",
        paidOn: isoDateOfInstant(charge.paid_at, context.workspaceTimezone),
        payerNames: payerNames(charge.clients, charge.client_entities),
        taxId: charge.clients?.tax_id ?? null,
      },
    ];
  });
  const loadFailed = Boolean(pendingRows.error || paidRows.error);

  return (
    <AccountShell
      description="Leia o extrato do banco e dê baixa de uma vez nas cobranças que ele paga."
      title="Conciliar extrato"
    >
      <MvpStatusMessage status={status} />
      <div className="page-toolbar">
        <Link className="button button--ghost button--small" href="/cobrancas">
          <Icon className="size-4" name="arrow-left" /> Voltar para cobranças
        </Link>
      </div>
      {loadFailed ? (
        // Sem a lista completa, a checagem de pagamento repetido ficaria cega: melhor parar.
        <p className="helper-note text-negative" role="alert">
          <Icon className="size-4" name="alert" />
          <span>Não foi possível carregar as cobranças. Recarregue a página para conciliar.</span>
        </p>
      ) : (
        <StatementReconciler
          pending={pending}
          readOnly={context.guest}
          settled={settled}
          since={since}
          today={today}
        />
      )}
    </AccountShell>
  );
}
