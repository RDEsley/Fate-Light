"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { SettleChargeButton } from "@/app/cobrancas/settle-charge-button";
import { SettleExpenseButton } from "@/app/despesas/settle-expense-button";
import { Money } from "@/components/ui/money";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { ClientOption } from "@/components/ui/form-controls";
import { Icon, type IconName } from "@/components/ui/icon";
import { SearchInput } from "@/components/ui/search-input";
import { ListPagination } from "@/components/ui/list-pagination";
import { CollapsibleRecordGroup } from "@/components/ui/collapsible-record-group";
import { RecordCell, RecordList, RecordRow } from "@/components/ui/record-row";
import {
  alertBucketLabels,
  alertRecurrences,
  alertSourceOrder,
  alertSources,
  type AlertBucket,
  type AlertRow,
  type AlertSource,
} from "@/features/alerts/board";
import { calendarKey } from "@/features/alerts/calendar";
import { formatCurrency, formatDatePtBr } from "@/features/mvp/format";
import { foldSearchText } from "@/features/search/list-query";
import { defaultPageSize } from "@/features/search/pagination";

import { deleteManualAlert, resolveManualAlert, snoozeManualAlert } from "./actions";
import { useCalendarMarks } from "./calendar-export";
import { markInCalendar } from "./calendar-store";
import { ManualAlertForm } from "./manual-alert-form";

type BucketFilter = AlertBucket | "all";
type SourceFilter = AlertSource | "all";

const columns = "minmax(0, 1fr) 6.5rem 7.5rem 6.5rem 6.75rem 1rem";
const columnLabels = ["Alerta", "Tipo", "Prazo", "Data", "", ""];

const bucketCards: { icon: IconName; tone: string; value: BucketFilter }[] = [
  { icon: "alert-circle", tone: "negative", value: "overdue" },
  { icon: "calendar", tone: "warning", value: "week" },
  { icon: "history", tone: "violet", value: "later" },
  { icon: "bell", tone: "brand", value: "all" },
];

const deadlineClasses = {
  danger: "charge-status--overdue",
  neutral: "charge-status--cancelled",
  warning: "charge-status--pending",
};

const deadlineIcons: Record<keyof typeof deadlineClasses, IconName> = {
  danger: "alert-circle",
  neutral: "calendar",
  warning: "bell",
};

const sourceIcons: Record<AlertSource, IconName> = {
  adjustment: "briefcase",
  charge: "receipt",
  domain: "globe",
  expense: "wallet",
  manual: "bell",
  product: "trend-up",
  report: "file",
};

const groupTitles: Record<AlertBucket, string> = {
  later: "Mais adiante",
  overdue: "Atrasados",
  undated: "Sem data prevista",
  week: "Esta semana",
};

const groupIcons: Record<AlertBucket, IconName> = {
  later: "calendar",
  overdue: "alert-circle",
  undated: "help",
  week: "bell",
};

/** Linhas seguidas do mesmo prazo viram um grupo; a lista já chega ordenada por prazo. */
function groupByBucket(rows: AlertRow[]) {
  const groups: { bucket: AlertBucket; rows: AlertRow[] }[] = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last?.bucket === row.bucket) last.rows.push(row);
    else groups.push({ bucket: row.bucket, rows: [row] });
  }
  return groups;
}

const snoozeOptions = [
  { days: "1", label: "Adiar para amanhã" },
  { days: "7", label: "Adiar 7 dias" },
  { days: "30", label: "Adiar 30 dias" },
];

/**
 * Central de alertas: os cartões do topo são o filtro por prazo, a busca e as pílulas filtram
 * por texto e tipo e a lista mostra uma linha por alerta. Tudo é filtrado no navegador — a lista já
 * veio inteira, então trocar de filtro não custa uma ida ao servidor.
 */
export function AlertBoard({
  children,
  clients = [],
  focusId,
  rows,
  today,
  total,
}: {
  /** Painel de criação: fica entre os filtros e a lista, como em Cobranças e Despesas. */
  children?: ReactNode;
  clients?: ClientOption[];
  /** Alerta citado por `?focus=`: a linha já abre e recebe o destaque. */
  focusId?: string;
  rows: AlertRow[];
  today: string;
  total: number;
}) {
  const [bucket, setBucket] = useState<BucketFilter>("all");
  const [source, setSource] = useState<SourceFilter>("all");
  const [query, setQuery] = useState("");
  const [size, setSize] = useState<number>(defaultPageSize);
  // A página do alerta citado já vem escolhida, para ele não ficar escondido na paginação.
  const [page, setPage] = useState(
    () =>
      Math.floor(
        Math.max(
          0,
          rows.findIndex((row) => row.id === focusId),
        ) / defaultPageSize,
      ) + 1,
  );

  const wanted = foldSearchText(query);
  const matching = wanted
    ? rows.filter((row) =>
        foldSearchText(
          [
            row.subject,
            row.owner,
            row.notes,
            alertSources[row.source].label,
            row.amount === null ? null : formatCurrency(row.amount),
            formatDatePtBr(row.date),
          ]
            .filter(Boolean)
            .join(" "),
        ).includes(wanted),
      )
    : rows;
  const inBucket = bucket === "all" ? matching : matching.filter((row) => row.bucket === bucket);
  const visible = source === "all" ? inBucket : inBucket.filter((row) => row.source === source);
  const sources = alertSourceOrder.filter((value) => rows.some((row) => row.source === value));
  const filtering = bucket !== "all" || source !== "all" || Boolean(wanted);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(visible.length / size)));
  const shown = visible.slice((currentPage - 1) * size, currentPage * size);
  const countIn = (value: BucketFilter) =>
    value === "all" ? total : rows.filter((row) => row.bucket === value).length;

  const renderRow = (row: AlertRow) => (
    <AlertListRow
      clients={clients}
      defaultOpen={row.id === focusId}
      key={row.id}
      row={row}
      today={today}
    />
  );

  const clear = () => {
    setBucket("all");
    setSource("all");
    setQuery("");
    setPage(1);
  };
  const filterBy = (apply: () => void) => {
    apply();
    setPage(1);
  };

  return (
    <>
      <div aria-label="Filtrar alertas por prazo" className="alert-filters" role="group">
        {bucketCards.map((card) => {
          const selected = bucket === card.value;
          return (
            <button
              aria-pressed={selected}
              className="alert-filter"
              data-tone={card.tone}
              key={card.value}
              // Clicar de novo no cartão ativo solta o filtro, como um interruptor.
              onClick={() => filterBy(() => setBucket(selected ? "all" : card.value))}
              type="button"
            >
              <span className="alert-filter__icon">
                <Icon className="size-4" name={card.icon} />
              </span>
              <span className="alert-filter__label">
                {card.value === "all" ? "Total aberto" : alertBucketLabels[card.value]}
              </span>
              <strong className="alert-filter__value">{countIn(card.value)}</strong>
            </button>
          );
        })}
      </div>

      <label className="panel-card alert-search">
        <span className="sr-only">Buscar alertas</span>
        <Icon className="text-muted size-4 shrink-0" name="search" />
        <SearchInput
          onChange={(event) => filterBy(() => setQuery(event.target.value))}
          placeholder="Buscar por assunto, cliente, valor ou data..."
          value={query}
        />
      </label>

      {sources.length > 1 || filtering ? (
        <div className="alert-toolbar">
          {sources.length > 1 ? (
            <div aria-label="Filtrar alertas por tipo" className="filter-pills" role="group">
              <button
                aria-pressed={source === "all"}
                onClick={() => filterBy(() => setSource("all"))}
                type="button"
              >
                Todos os tipos
              </button>
              {sources.map((value) => (
                <button
                  aria-pressed={source === value}
                  key={value}
                  onClick={() => filterBy(() => setSource(source === value ? "all" : value))}
                  type="button"
                >
                  {alertSources[value].plural}
                  <span>{inBucket.filter((row) => row.source === value).length}</span>
                </button>
              ))}
            </div>
          ) : null}
          {filtering ? (
            <p className="alert-toolbar__status" role="status">
              <span>
                {visible.length} de {rows.length} {rows.length === 1 ? "alerta" : "alertas"}
              </span>
              <button className="alert-toolbar__clear" onClick={clear} type="button">
                <Icon className="size-3.5" name="x" /> Limpar filtro
              </button>
            </p>
          ) : null}
        </div>
      ) : null}

      {children}

      {visible.length ? (
        <RecordList columns={columns} head={columnLabels}>
          {bucket === "all"
            ? groupByBucket(shown).map((group) => (
                // Cada prazo recolhe sozinho, e a escolha fica salva no dispositivo.
                <CollapsibleRecordGroup
                  count={visible.filter((row) => row.bucket === group.bucket).length}
                  forceOpen={group.rows.some((row) => row.id === focusId)}
                  icon={groupIcons[group.bucket]}
                  key={group.bucket}
                  storageKey={`alerts-${group.bucket}`}
                  title={groupTitles[group.bucket]}
                >
                  {group.rows.map(renderRow)}
                </CollapsibleRecordGroup>
              ))
            : shown.map(renderRow)}
        </RecordList>
      ) : (
        <section className="empty-state">
          <span className="empty-state__icon">
            <Icon name="check" />
          </span>
          <strong>Nenhum alerta neste filtro</strong>
          <p>Não há nada aberto com essa combinação de busca, prazo e tipo.</p>
          <button className="button button--secondary button--small" onClick={clear} type="button">
            Limpar filtro
          </button>
        </section>
      )}
      <ListPagination
        label="Paginação de alertas"
        onChange={(target) => {
          setPage(target.page);
          setSize(target.size);
        }}
        page={currentPage}
        size={size}
        total={visible.length}
      />
    </>
  );
}

/**
 * Ação principal da linha. Cobrança e despesa são quitadas ali mesmo, com a mesma
 * confirmação das listas de origem; o restante leva ao registro.
 */
function AlertQuickAction({ row }: { row: AlertRow }) {
  if (row.manualId) {
    return (
      <form action={resolveManualAlert}>
        <input name="id" type="hidden" value={row.manualId} />
        <SubmitButton className="button--small" idleLabel="Resolver" pendingLabel="…" />
      </form>
    );
  }
  const amountLabel = row.amount ? formatCurrency(row.amount) : "Cortesia";
  if (row.source === "charge" && row.recordId) {
    return (
      <SettleChargeButton
        amountLabel={amountLabel}
        chargeId={row.recordId}
        courtesy={row.amount === 0}
        description={row.subject}
        returnTo="/alertas"
      />
    );
  }
  if (row.source === "expense" && row.recordId) {
    return (
      <SettleExpenseButton
        amount={row.amount}
        amountLabel={amountLabel}
        description={row.subject}
        expenseId={row.recordId}
        paidByCompany={row.paidByCompany}
        recurring={row.recurring}
        returnTo="/alertas"
      />
    );
  }
  return (
    <Link
      aria-label={`${alertSources[row.source].open}: ${row.subject}`}
      className="button button--secondary button--small"
      href={row.href as Route}
    >
      {row.source === "product" ? "Registrar" : "Abrir"}
    </Link>
  );
}

function AlertListRow({
  clients,
  defaultOpen,
  row,
  today,
}: {
  clients: ClientOption[];
  defaultOpen: boolean;
  row: AlertRow;
  today: string;
}) {
  const kind = alertSources[row.source];
  // Salvar volta para esta mesma tela sem remontar a linha. Guardar a versão aberta, em vez de
  // um liga/desliga, faz a edição fechar sozinha quando o lembrete chega com outros dados.
  const version = JSON.stringify([
    row.amount,
    row.clientId,
    row.date,
    row.notes,
    row.recurrence,
    row.subject,
    row.urgent,
  ]);
  const [editedVersion, setEditedVersion] = useState<string | null>(null);
  const editing = editedVersion === version;
  // Cliente arquivado não vem na lista; sem ele aqui o campo apareceria vazio e, quando não
  // há cliente ativo nenhum, salvar desfaria o vínculo.
  const formClients =
    row.clientId && !clients.some((client) => client.id === row.clientId)
      ? [...clients, { id: row.clientId, name: row.owner ?? "Cliente", status: "archived" }]
      : clients;
  const inCalendar = useCalendarMarks().includes(calendarKey(row));
  const subtitle = [
    row.urgent ? "Urgente" : null,
    inCalendar ? "Na agenda" : null,
    row.owner,
    row.manualId ? row.notes : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <RecordRow
      amount={row.bucket === "undated" ? "Sem data" : formatDatePtBr(row.date)}
      cells={
        <RecordCell label="Tipo">
          <span className="alert-kind">
            <Icon className="size-4" name={sourceIcons[row.source]} />
            {kind.label}
          </span>
        </RecordCell>
      }
      defaultOpen={defaultOpen}
      id={row.id}
      quickAction={
        <span className="alert-quick">
          <AlertQuickAction row={row} />
        </span>
      }
      status={
        <span className={`charge-status ${deadlineClasses[row.deadline.tone]}`}>
          <Icon className="size-3.5" name={deadlineIcons[row.deadline.tone]} />
          {row.deadline.label}
        </span>
      }
      subtitle={subtitle || undefined}
      title={row.subject}
      tone={row.bucket === "overdue" ? "danger" : "neutral"}
    >
      <dl className="record-facts">
        <div>
          <dt>Tipo</dt>
          <dd>{kind.label}</dd>
        </div>
        {inCalendar ? (
          <div>
            <dt>Agenda</dt>
            <dd>
              <span className="calendar-mark">
                <Icon className="size-3.5" name="check" /> Na agenda
              </span>
            </dd>
          </div>
        ) : null}
        {row.bucket === "undated" ? (
          <div>
            <dt>Vencimento</dt>
            <dd>Sem data prevista · aberta em {formatDatePtBr(row.date)}</dd>
          </div>
        ) : (
          <div>
            <dt>{row.manualId ? "Data do lembrete" : "Vencimento"}</dt>
            <dd>{formatDatePtBr(row.date)}</dd>
          </div>
        )}
        {row.amount !== null ? (
          <div>
            <dt>Valor</dt>
            <dd>
              <Money value={row.amount} />
            </dd>
          </div>
        ) : null}
        {row.owner ? (
          <div>
            <dt>Cliente</dt>
            <dd>{row.owner}</dd>
          </div>
        ) : null}
        {row.manualId ? (
          <div>
            <dt>Prioridade</dt>
            <dd>{row.urgent ? "Urgente" : "Atenção"}</dd>
          </div>
        ) : null}
        {row.recurrence !== "none" ? (
          <div>
            <dt>Repetição</dt>
            <dd>{alertRecurrences.find(({ value }) => value === row.recurrence)?.label}</dd>
          </div>
        ) : null}
      </dl>
      {row.manualId && row.notes ? (
        <p className="helper-note">
          <Icon className="size-4" name="info" /> {row.notes}
        </p>
      ) : null}
      <div className="record-actions">
        {row.manualId ? (
          snoozeOptions.map((option) => (
            <form action={snoozeManualAlert} key={option.days}>
              <input name="id" type="hidden" value={row.manualId} />
              <input name="days" type="hidden" value={option.days} />
              <button className="service-action" type="submit">
                <Icon className="size-4" name="history" /> {option.label}
              </button>
            </form>
          ))
        ) : (
          <Link className="service-action" href={row.href as Route}>
            <Icon className="size-4" name={sourceIcons[row.source]} /> {kind.open}
          </Link>
        )}
        {row.source === "domain" && row.recordId ? (
          <Link
            className="service-action"
            href={
              (row.renewalExpenseId
                ? `/despesas?focus=${row.renewalExpenseId}`
                : `/despesas?action=new-expense&domain=${row.recordId}#nova-despesa`) as Route
            }
          >
            <Icon className="size-4" name="wallet" />{" "}
            {row.renewalExpenseId ? "Ver despesa de renovação" : "Criar despesa de renovação"}
          </Link>
        ) : null}
        {row.manualId && row.clientId ? (
          // A âncora leva à seção de lembretes da ficha, onde este alerta aparece.
          <Link className="service-action" href={`/clientes/${row.clientId}#lembretes` as Route}>
            <Icon className="size-4" name="user" /> Abrir cliente
          </Link>
        ) : null}
        {row.manualId ? (
          <>
            <button
              aria-expanded={editing}
              className="service-action"
              onClick={() => setEditedVersion(editing ? null : version)}
              type="button"
            >
              <Icon className="size-4" name="edit" /> {editing ? "Fechar edição" : "Editar"}
            </button>
            <form action={deleteManualAlert}>
              <input name="id" type="hidden" value={row.manualId} />
              <ConfirmDialog
                className="service-action"
                confirmLabel="Excluir alerta"
                confirmation="O lembrete deixa de existir e, se ele se repete, a série para aqui. Para só tirá-lo da lista, use Resolver."
                icon="trash"
                label="Excluir"
                title={`Excluir “${row.subject}”`}
                triggerIcon="trash"
              />
            </form>
          </>
        ) : null}
        {row.bucket === "undated" ? null : (
          <a
            className="service-action"
            href={row.calendarUrl}
            onClick={() => markInCalendar([calendarKey(row)])}
            rel="noreferrer noopener"
            target="_blank"
          >
            <Icon className="size-4" name="calendar" />{" "}
            {inCalendar ? "Abrir de novo no Google Agenda" : "Adicionar ao Google Agenda"}
          </a>
        )}
      </div>
      {editing && row.manualId ? (
        <div className="mt-3 grid gap-3">
          <p className="helper-note" role="note">
            <Icon className="size-4" name="info" />
            <span>
              Aqui você ajusta só o lembrete. O valor dele é uma referência e não entra no caixa: o
              que é pago ou recebido fica nos registros financeiros, despesas em{" "}
              <Link href="/despesas">Despesas</Link>, cobranças e serviços na{" "}
              {row.clientId ? (
                <Link href={`/clientes/${row.clientId}` as Route}>ficha do cliente</Link>
              ) : (
                "ficha do cliente"
              )}
              .
            </span>
          </p>
          <ManualAlertForm
            alert={{
              amount: row.amount,
              clientId: row.clientId,
              dueOn: row.date,
              id: row.manualId,
              notes: row.notes,
              recurrence: row.recurrence,
              severity: row.urgent ? "danger" : "warning",
              title: row.subject,
            }}
            clients={formClients}
            today={today}
          />
        </div>
      ) : null}
    </RecordRow>
  );
}
