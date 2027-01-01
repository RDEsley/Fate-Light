import type { Route } from "next";
import Link from "next/link";

import { Icon, type IconName } from "@/components/ui/icon";
import { SleepyMascot } from "@/components/ui/mascot";
import { alertSources, type AlertRow, type AlertSource } from "@/features/alerts/board";
import { agendaRows, type AgendaMoney } from "@/features/dashboard/agenda-money";
import { formatCurrency, formatDatePtBr } from "@/features/mvp/format";
import { countLabel } from "@/lib/text/count-label";

import { AttentionCollapse } from "./attention-collapse";

const sourceIcons: Record<AlertSource, IconName> = {
  adjustment: "briefcase",
  charge: "receipt",
  domain: "globe",
  expense: "wallet",
  manual: "bell",
  product: "trend-up",
  report: "file",
};

const deadlineClasses = {
  danger: "charge-status--overdue",
  neutral: "charge-status--cancelled",
  warning: "charge-status--pending",
};

/** O que dá para fazer ao abrir o registro; a baixa em si continua com confirmação lá. */
const sourceActions: Record<AlertSource, string> = {
  adjustment: "Revisar",
  charge: "Receber",
  domain: "Renovar",
  expense: "Pagar",
  manual: "Resolver",
  product: "Registrar",
  report: "Enviar",
};

/** Quantos itens a agenda do painel mostra; o restante fica na central de alertas. */
export const agendaSize = 6;

/**
 * "Precisa de atenção" do painel: um só bloco com o resumo e os próximos itens, do atraso
 * mais antigo ao que vence nesta semana. Antes eram seis quadros separados por tipo, que
 * repetiam a central de alertas e ocupavam a metade de baixo do painel.
 */
export function AttentionAgenda({
  money,
  rows,
  summary,
  total,
}: {
  /** Valores do topo; nulo quando a consulta falhou, e aí o bloco some em vez de mostrar zero. */
  money: AgendaMoney | null;
  /** Atrasados e desta semana, já ordenados por `toAlertRows`. */
  rows: AlertRow[];
  summary: string;
  total: number;
}) {
  const shown = agendaRows(rows, agendaSize);
  const rest = total - shown.length;
  const head = (
    <>
      <span className="attention-agenda__icon">
        <Icon name={total ? "bell" : "check"} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-black tracking-[.12em] uppercase">Precisa de atenção</p>
        <h2 className="mt-1 text-xl font-black" id="attention-title">
          {total
            ? `${total} ${total === 1 ? "alerta aberto" : "alertas abertos"}`
            : "Nenhuma urgência agora"}
        </h2>
        <p className="text-muted mt-1 text-sm">
          {total ? summary : "Tudo em dia. Aproveite para planejar o próximo passo."}
        </p>
      </div>
    </>
  );
  const allLink = (
    <Link className="attention-agenda__all" href="/alertas">
      Abrir central de alertas
    </Link>
  );
  const list = (
    <>
      {shown.length ? (
        <ul className="attention-agenda__list">
          {shown.map((row) => (
            <li key={row.id}>
              <Link className="attention-agenda__item" href={row.href as Route}>
                <span className={`charge-status ${deadlineClasses[row.deadline.tone]}`}>
                  {row.deadline.label}
                </span>
                <span className="attention-agenda__text">
                  <strong>{row.subject}</strong>
                  <small>
                    <Icon className="size-3.5 shrink-0" name={sourceIcons[row.source]} />
                    {[alertSources[row.source].label, row.owner].filter(Boolean).join(" · ")}
                  </small>
                </span>
                {/* Sem valor, a coluna mostra a data: ela não é um número a esconder. */}
                <span
                  className="attention-agenda__value"
                  data-financial-value={row.amount === null ? undefined : ""}
                >
                  {row.amount === null ? formatDatePtBr(row.date) : formatCurrency(row.amount)}
                </span>
                <span className="attention-agenda__action">
                  {sourceActions[row.source]}
                  <Icon className="size-3.5" name="chevron-right" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {rest > 0 && shown.length ? (
        <Link className="attention-agenda__more" href="/alertas">
          {rest === 1 ? "Mais 1 alerta" : `Mais ${rest} alertas`} na central
          <Icon className="size-4" name="chevron-right" />
        </Link>
      ) : null}
    </>
  );
  return (
    <section
      aria-labelledby="attention-title"
      className="attention-agenda"
      data-tone={total ? "warning" : "positive"}
    >
      <AttentionCollapse actions={allLink} head={head}>
        {/* Lista vazia também quando há alertas, mas nenhum atrasado ou da semana: antes o bloco
            abria sem nada dentro. */}
        {shown.length ? null : (
          <div className="attention-agenda__clear">
            <SleepyMascot />
            <div>
              <strong>Tudo em dia</strong>
              <p>
                {total
                  ? "Nada atrasado nem vencendo nesta semana. Os demais avisos estão na central."
                  : "Nenhum alerta aberto. Quando algo precisar de você, aparece aqui."}
              </p>
            </div>
          </div>
        )}
        {money ? <AgendaTotals money={money} /> : null}
        {list}
      </AttentionCollapse>
    </section>
  );
}

/**
 * Quanto está atrasado, quanto entra e quanto sai nos próximos sete dias: a contagem de
 * alertas dizia quantos itens havia, mas não quanto dinheiro estava em jogo.
 */
function AgendaTotals({ money }: { money: AgendaMoney }) {
  const { overdueReceivable, weekPayable, weekReceivable } = money;
  // Nada em jogo: o "Tudo em dia" do cabeçalho já diz isso, sem três zeros embaixo.
  if (
    !overdueReceivable.cents &&
    !weekReceivable.cents &&
    !weekPayable.cents &&
    !weekPayable.overdueCents
  ) {
    return null;
  }
  const items = [
    {
      cents: overdueReceivable.cents,
      helper: overdueReceivable.clients
        ? countLabel(overdueReceivable.clients, "cliente devendo", "clientes devendo")
        : "Ninguém em atraso",
      helperIsMoney: false,
      href: "/cobrancas?state=overdue",
      label: "A receber atrasado",
      tone: "negative",
    },
    {
      cents: weekReceivable.cents,
      helper: weekReceivable.count
        ? countLabel(weekReceivable.count, "cobrança", "cobranças")
        : "Nada vence na semana",
      helperIsMoney: false,
      href: "/cobrancas?state=next7",
      label: "A receber em 7 dias",
      tone: "positive",
    },
    {
      cents: weekPayable.cents,
      helper: weekPayable.overdueCents
        ? `Mais ${formatCurrency(weekPayable.overdueCents / 100)} já vencido`
        : weekPayable.count
          ? countLabel(weekPayable.count, "despesa", "despesas")
          : "Nada vence na semana",
      helperIsMoney: weekPayable.overdueCents > 0,
      href: "/despesas?due=next7",
      label: "A pagar em 7 dias",
      tone: weekPayable.overdueCents ? "negative" : "warning",
    },
  ] as const;
  return (
    <ul aria-label="Valores em jogo" className="attention-agenda__totals">
      {items.map((item) => (
        <li key={item.label}>
          <Link
            className="attention-agenda__total"
            data-tone={item.tone}
            data-zero={item.cents === 0 ? "true" : undefined}
            href={item.href as Route}
          >
            <small>{item.label}</small>
            <strong data-financial-value>{formatCurrency(item.cents / 100)}</strong>
            {/* O "já vencido" traz valor: some junto quando a privacidade esconde os números. */}
            <span data-financial-value={item.helperIsMoney ? "" : undefined}>{item.helper}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
