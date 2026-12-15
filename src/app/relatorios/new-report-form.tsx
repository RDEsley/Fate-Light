"use client";

import type { Route } from "next";
import Link from "next/link";
import { useId, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { ClientCombobox, type ClientOption } from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";
import { initialMonth, type ClientMonths } from "@/features/reports/month-availability";
import { monthPeriod, periodFor, periodLabel, periodTitle } from "@/features/reports/periods";

import { MonthCalendar, monthStateLabel } from "./_components/month-calendar";
import { openReportForPeriod } from "./actions";

const importHref = "/relatorios?importar=1#importar-relatorio" as Route;

/**
 * Relatório de um cliente num mês. O calendário só oferece os meses com números importados ou
 * com relatório; o botão diz o que vai acontecer: abrir o que já existe ou criar o rascunho.
 */
export function NewReportForm({
  clients,
  defaultClientId,
  months,
  requestedLabel,
  requestedMonth,
}: {
  clients: ClientOption[];
  defaultClientId?: string;
  months: Record<string, ClientMonths>;
  /** Período pedido pelo link, com o tipo certo (mês ou ciclo), para o aviso de falta de números. */
  requestedLabel?: string | null;
  requestedMonth?: string | null;
}) {
  const labelId = useId();
  const [clientId, setClientId] = useState(defaultClientId ?? "");
  const clientMonths = clientId ? (months[clientId] ?? {}) : null;
  const [selected, setSelected] = useState(() =>
    clientMonths ? initialMonth(clientMonths, requestedMonth) : null,
  );
  const client = clients.find((option) => option.id === clientId);
  const chosen = selected && clientMonths ? clientMonths[selected] : undefined;
  const missingRequest =
    clientId === defaultClientId && requestedMonth && clientMonths && !clientMonths[requestedMonth]
      ? (requestedLabel ?? periodLabel(monthPeriod(requestedMonth)))
      : null;

  const chooseClient = (option: ClientOption | null) => {
    setClientId(option?.id ?? "");
    setSelected(option ? initialMonth(months[option.id] ?? {}, null) : null);
  };

  return (
    <Form action={openReportForPeriod} className="grid gap-4">
      <ClientCombobox
        clients={clients}
        defaultValue={defaultClientId}
        hint="Só os meses com números importados podem virar relatório."
        onSelect={chooseClient}
      />

      {!clientMonths ? (
        <p className="report-picker__note">
          <Icon className="size-4" name="calendar" />
          Escolha o cliente para ver os meses disponíveis.
        </p>
      ) : !Object.keys(clientMonths).length ? (
        <div className="report-picker__empty" role="status">
          <Icon className="size-5" name="upload" />
          <span>
            <strong>{client?.name ?? "Este cliente"} ainda não tem números importados.</strong>
            <span className="text-muted block text-sm">
              Importe o arquivo do relatório; os meses aparecem aqui logo depois.
            </span>
          </span>
          <Link className="button button--secondary button--small" href={importHref}>
            Importar arquivo
          </Link>
        </div>
      ) : (
        <div className="grid gap-3">
          <span className="text-sm font-semibold" id={labelId}>
            Mês
          </span>
          {missingRequest ? (
            <p className="report-picker__note" data-tone="warning" role="status">
              <Icon className="size-4" name="info" />
              <span>
                Os números de {missingRequest} ainda não foram importados.{" "}
                <Link className="client-detail-link" href={importHref}>
                  Importar arquivo
                </Link>
              </span>
            </p>
          ) : null}
          <MonthCalendar
            key={clientId}
            labelledBy={labelId}
            months={clientMonths}
            onChange={setSelected}
            value={selected}
          />
        </div>
      )}

      {chosen ? (
        <input name="period" type="hidden" value={`${chosen.kind}.${chosen.start}`} />
      ) : null}
      {chosen && selected ? (
        <FormActions>
          {/* No celular as ações empilham ao contrário (column-reverse) e o resumo ia para baixo
              do botão; ele precisa ser lido antes de abrir ou criar. */}
          <p className="text-muted mr-auto text-sm max-[479px]:order-last" role="status">
            <strong className="text-foreground">
              {periodTitle(periodFor(chosen.kind, chosen.start))}
            </strong>{" "}
            · {chosen.reportId ? monthStateLabel(chosen) : "relatório ainda não criado"}
          </p>
          {chosen.reportId ? (
            <Link
              className="button button--primary"
              href={`/relatorios/${chosen.reportId}` as Route}
            >
              Abrir relatório
            </Link>
          ) : (
            <SubmitButton idleLabel="Criar relatório" pendingLabel="Criando…" />
          )}
        </FormActions>
      ) : null}
    </Form>
  );
}
