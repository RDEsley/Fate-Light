import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AccountShell } from "@/app/_components/account-shell";
import { MvpStatusMessage } from "@/app/_components/mvp-status-message";
import { RecordChecklist, type ChecklistItem } from "@/app/produtos/record-checklist";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { SelectField } from "@/components/ui/select-field";
import { formatDatePtBr, isoDateOfInstant } from "@/features/mvp/format";
import { identifierSchema } from "@/features/mvp/schemas";
import { uuidParameter } from "@/features/search/list-query";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";
import { countLabel } from "@/lib/text/count-label";

import { moveClientRecordsToProduct } from "../../actions";

export const metadata: Metadata = { title: "Trazer lançamentos de um cliente" };

/** Mais que isso por vez deixa a conferência impossível; o resto fica para outra leva. */
const batchSize = 200;

/**
 * Para quem cadastrou a própria empresa como cliente. A pessoa escolhe o cliente, confere cada
 * lançamento e confirma; o sistema nunca deduz nem move sozinho.
 */
export default async function MoveToProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ productId: string }>;
  searchParams: Promise<{ cliente?: string; status?: string }>;
}) {
  const [{ productId }, parameters, context] = await Promise.all([
    params,
    searchParams,
    requireWorkspaceContext(),
  ]);
  const id = identifierSchema.safeParse(productId);
  if (!id.success) notFound();
  const { supabase, workspaceId, workspaceTimezone } = context;
  const clientId = uuidParameter(parameters.cliente);
  const [{ data: product }, { data: clients }, charges, expenses] = await Promise.all([
    supabase
      .from("own_products")
      .select("id, name")
      .eq("workspace_id", workspaceId)
      .eq("id", id.data)
      .maybeSingle(),
    fetchAllRows((from, to) =>
      supabase
        .from("clients")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name")
        .order("id")
        .range(from, to),
    ),
    clientId
      ? supabase
          .from("charges")
          .select(
            "id, description, paid_at, gross_total, media_budget, additional_fee, additional_fee_is_revenue",
          )
          .eq("workspace_id", workspaceId)
          .eq("client_id", clientId)
          .eq("status", "paid")
          .order("paid_at", { ascending: false })
          .limit(batchSize)
      : null,
    clientId
      ? supabase
          .from("expenses")
          .select("id, description, amount, due_date, status")
          .eq("workspace_id", workspaceId)
          .eq("client_id", clientId)
          .order("due_date", { ascending: false })
          .limit(batchSize)
      : null,
  ]);
  if (!product) notFound();
  if (charges?.error || expenses?.error) throw new Error("Não foi possível carregar o cliente.");

  const movable = (charges?.data ?? []).filter(
    (charge) =>
      Number(charge.media_budget) === 0 &&
      (Number(charge.additional_fee) === 0 || charge.additional_fee_is_revenue),
  );
  const blocked = (charges?.data?.length ?? 0) - movable.length;
  const items: ChecklistItem[] = [
    ...movable.map((charge) => ({
      amount: charge.gross_total,
      field: "chargeId" as const,
      id: charge.id,
      note: `Receita · recebida em ${formatDatePtBr(charge.paid_at ? isoDateOfInstant(charge.paid_at, workspaceTimezone) : null)}`,
      title: charge.description,
    })),
    ...(expenses?.data ?? []).map((expense) => ({
      amount: expense.amount,
      field: "expenseId" as const,
      id: expense.id,
      note: `Despesa · ${formatDatePtBr(expense.due_date)} · ${expense.status === "paid" ? "paga" : "a pagar"}`,
      title: expense.description,
    })),
  ];
  const client = clients.find((entry) => entry.id === clientId);

  return (
    <AccountShell
      actions={
        <Link className="button button--secondary" href={`/produtos/${product.id}` as Route}>
          <Icon className="size-4" name="arrow-left" /> Voltar ao produto
        </Link>
      }
      description="Para quando a própria empresa foi cadastrada como cliente. Valores e datas não mudam."
      title={`Trazer lançamentos para ${product.name}`}
    >
      <MvpStatusMessage status={parameters.status} />
      <form
        className="panel-card mb-4 grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"
        method="get"
      >
        <SelectField
          defaultValue={clientId ?? ""}
          label="De qual cliente"
          name="cliente"
          options={clients.map((entry) => ({ label: entry.name, value: entry.id }))}
          placeholder="Escolha o cliente"
        />
        <button className="button button--primary" type="submit">
          Ver lançamentos
        </button>
      </form>
      {client && items.length ? (
        <form action={moveClientRecordsToProduct} className="panel-card">
          <input name="id" type="hidden" value={product.id} />
          <input name="clientId" type="hidden" value={client.id} />
          <h2 className="text-lg font-black">Lançamentos de {client.name}</h2>
          <p className="text-muted mt-1 mb-3 text-sm">
            Marque só o que é do produto. Cobranças a receber e canceladas ficam no cliente.
            {blocked
              ? ` ${countLabel(blocked, "cobrança com verba ou repasse de terceiros não pode ser trazida", "cobranças com verba ou repasse de terceiros não podem ser trazidas")}.`
              : ""}
          </p>
          <RecordChecklist items={items} label={`Lançamentos de ${client.name}`}>
            <ConfirmDialog
              className="button button--primary button--small"
              confirmLabel="Trazer para o produto"
              confirmation={`Os lançamentos marcados saem da ficha de ${client.name} e passam a ser de ${product.name}. Valores e datas continuam iguais. Não há volta automática.`}
              icon="swap"
              label="Conferir e trazer"
              title={product.name}
            />
          </RecordChecklist>
        </form>
      ) : client ? (
        <EmptyState icon="receipt" title="Nada para trazer">
          {client.name} não tem receita paga nem despesa que possa ir para o produto.
        </EmptyState>
      ) : null}
    </AccountShell>
  );
}
