import type { Metadata, Route } from "next";
import Link from "next/link";

import { AccountShell } from "@/app/_components/account-shell";
import { Icon } from "@/components/ui/icon";
import { AllClearArt } from "@/components/ui/all-clear-art";
import { FocusRecord } from "@/components/ui/focus-record";
import { FormPanel } from "@/components/ui/form-panel";
import { StatusToast } from "@/components/ui/toaster";
import { getAttentionItems } from "@/features/alerts/attention";
import { toAlertRows } from "@/features/alerts/board";
import { isoDateInTimeZone } from "@/features/mvp/format";
import { clientEntityTypeLabel } from "@/features/clients/entity-schemas";
import { loadExpenseCategoryOptions } from "@/features/mvp/load-expense-categories";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";

import { AlertBoard } from "./alert-board";
import { CalendarExport } from "./calendar-export";
import { AlertCreator } from "./alert-creator";

export const metadata: Metadata = { title: "Alertas" };

const statusMessages: Record<string, { message: string; tone: "error" | "success" | "warning" }> = {
  created: { message: "Alerta criado. Ele já está no seu radar.", tone: "success" },
  deleted: { message: "Alerta excluído.", tone: "success" },
  error: { message: "Não foi possível salvar o alerta. Tente novamente.", tone: "error" },
  "charge-already-settled": {
    message: "Esta cobrança já estava recebida. Nada foi alterado.",
    tone: "warning",
  },
  "expense-already-settled": {
    message: "Esta despesa já estava paga. Nenhuma nova ocorrência foi criada.",
    tone: "warning",
  },
  "expense-paid-invoice": { message: "Despesa paga e nota fiscal anexada.", tone: "success" },
  "expense-payment-source-invalid": {
    message:
      "Revise de onde saiu o dinheiro: no pagamento dividido, a parte da empresa fica entre zero e o valor, e empréstimo ou outra pessoa pedem o nome.",
    tone: "error",
  },
  "expense-paid-invoice-error": {
    message: "Despesa paga, mas a nota fiscal não foi anexada. Anexe de novo em Despesas.",
    tone: "warning",
  },
  "expense-next-scheduled": {
    message: "Despesa paga. A próxima ocorrência já está no radar.",
    tone: "success",
  },
  invalid: { message: "Revise o título, a data e a prioridade.", tone: "error" },
  "not-open": {
    message: "Este lembrete já foi resolvido ou excluído. Nada foi alterado.",
    tone: "warning",
  },
  "invoice-invalid": {
    message: "Escolha uma nota fiscal válida em PDF, JPEG, PNG ou WebP. Nada foi pago.",
    tone: "error",
  },
  "invoice-too-large": {
    message: "A nota fiscal ultrapassa o limite de 4 MB. Nada foi pago.",
    tone: "error",
  },
  "extra-invalid": {
    message: "Revise o valor adicional e a descrição. Nada foi recebido.",
    tone: "error",
  },
  "paid-extra": {
    message: "Pagamento registrado com o valor adicional, lançado à parte e vinculado à cobrança.",
    tone: "success",
  },
  "paid-proof": { message: "Cobrança recebida e comprovante anexado.", tone: "success" },
  "paid-proof-error": {
    message: "Cobrança recebida, mas o comprovante não foi anexado. Anexe de novo em Cobranças.",
    tone: "warning",
  },
  "proof-invalid": {
    message: "Escolha um comprovante válido em PDF, JPEG, PNG ou WebP. Nada foi recebido.",
    tone: "error",
  },
  "proof-too-large": {
    message: "O comprovante ultrapassa o limite de 4 MB. Nada foi recebido.",
    tone: "error",
  },
  "payment-date-invalid": {
    message: "A data do pagamento não pode estar no futuro.",
    tone: "error",
  },
  paid: {
    message:
      "Pagamento registrado e alerta retirado da lista. Se havia próximo ciclo, ele já está agendado.",
    tone: "success",
  },
  repeated: { message: "Alerta resolvido. O próximo já está agendado.", tone: "success" },
  resolved: { message: "Alerta resolvido e retirado da lista aberta.", tone: "success" },
  snoozed: { message: "Alerta adiado. A nova data já vale no radar.", tone: "success" },
  updated: { message: "Alerta atualizado.", tone: "success" },
};

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; client?: string; focus?: string; status?: string }>;
}) {
  const { action, client: clientParam, focus, status } = await searchParams;
  const context = await requireWorkspaceContext();
  const [attention, { data: clients }, { data: entityRows }, categoryOptions] = await Promise.all([
    getAttentionItems(context),
    fetchAllRows((from, to) =>
      context.supabase
        .from("clients")
        .select("id, name, trade_name, commercial_status")
        .eq("workspace_id", context.workspaceId)
        .is("archived_at", null)
        .order("name")
        .order("id")
        .range(from, to),
    ),
    // Empresas/marcas ativas: a despesa criada pela central permite escolher uma.
    fetchAllRows((from, to) =>
      context.supabase
        .from("client_entities")
        .select("id, client_id, display_name, entity_type")
        .eq("workspace_id", context.workspaceId)
        .eq("status", "active")
        .is("archived_at", null)
        .order("display_name")
        .order("id")
        .range(from, to),
    ),
    loadExpenseCategoryOptions(context),
  ]);
  const entityOptions = entityRows.map((entity) => ({
    clientId: entity.client_id,
    id: entity.id,
    name: entity.display_name,
    typeLabel: clientEntityTypeLabel(entity.entity_type),
  }));
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const rows = toAlertRows(attention.items, today);
  // Sem data prevista não tem dia para ir à agenda.
  const calendarRows = rows.filter((row) => row.bucket !== "undated");
  const feedback = status ? (statusMessages[status] ?? statusMessages.error) : null;
  const clientOptions = (clients ?? []).map((client) => ({
    id: client.id,
    name: client.name,
    status: client.commercial_status,
    tradeName: client.trade_name,
  }));
  // `?client=` vem do botão "Novo lembrete" da ficha: abre o formulário já com o cliente.
  const presetClientId = clientOptions.find((client) => client.id === clientParam)?.id;
  const focusId = rows.some((row) => row.id === focus) ? focus : undefined;

  // O formulário aparece quando pedido (botão do topo ou "Novo lembrete" da ficha); fechado,
  // ele ocupava uma faixa inteira entre os filtros e a lista.
  const showCreator = action === "new" || Boolean(presetClientId);
  const creator = showCreator ? (
    <FormPanel
      className="mb-5"
      defaultOpen
      description="Lembrete, despesa ou cobrança"
      id="criar-alerta"
      title="Criar"
    >
      <AlertCreator
        categoryOptions={categoryOptions}
        clients={clientOptions}
        defaultClientId={presetClientId}
        entities={entityOptions}
        today={today}
      />
    </FormPanel>
  ) : null;

  return (
    <AccountShell
      actions={
        <div className="flex flex-wrap gap-2">
          {calendarRows.length ? <CalendarExport rows={calendarRows} /> : null}
          <Link className="button button--secondary" href="/perfil#alertas">
            <Icon className="size-4" name="settings" /> Config. alertas
          </Link>
          <Link
            className="button button--primary"
            href={"/alertas?action=new#criar-alerta" as Route}
          >
            <Icon className="size-4" name="plus" /> Novo alerta
          </Link>
        </div>
      }
      description="Veja o que venceu e o que está chegando antes de virar um problema."
      title="Central de alertas"
    >
      {feedback ? <StatusToast message={feedback.message} tone={feedback.tone} /> : null}
      <FocusRecord targetId={focusId} />
      {attention.total > rows.length ? (
        <p className="helper-note mb-4" role="status">
          <Icon className="size-4" name="info" />
          Há {attention.total} alertas abertos. A tela exibe primeiro os {rows.length} de maior
          prioridade; resolva os itens atendidos para avançar pela fila.
        </p>
      ) : null}

      {rows.length ? (
        <AlertBoard
          clients={clientOptions}
          focusId={focusId}
          rows={rows}
          today={today}
          total={attention.total}
        >
          {creator}
        </AlertBoard>
      ) : (
        <>
          {creator}
          <section className="empty-state">
            <AllClearArt />
            <strong>Tudo em dia por aqui</strong>
            <p>
              Quando uma cobrança, despesa ou domínio se aproximar do vencimento, ele aparecerá
              aqui.
            </p>
          </section>
        </>
      )}
    </AccountShell>
  );
}
