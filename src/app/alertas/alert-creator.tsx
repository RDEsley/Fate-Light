"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";

import { ExpenseForm } from "@/app/despesas/expense-form";
import type { ClientEntityOption, ClientOption } from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";
import { SelectField } from "@/components/ui/select-field";
import { isBillableClientStatus } from "@/features/clients/status";

import { ManualAlertForm } from "./manual-alert-form";

type CreateKind = "reminder" | "expense" | "charge";

const kinds: { label: string; value: CreateKind }[] = [
  { label: "Só um lembrete", value: "reminder" },
  { label: "Despesa", value: "expense" },
  { label: "Cobrança", value: "charge" },
];

/**
 * Ponto único de criação da central. Lembrete nasce aqui; despesa usa o mesmo formulário e a
 * mesma ação de Despesas (não há um segundo caminho de gravação), e cobrança depende de
 * serviço e empresa do cliente, então a central só escolhe o cliente e leva à ficha com o
 * formulário de cobrança avulsa já aberto.
 */
export function AlertCreator({
  categoryOptions,
  clients,
  defaultClientId,
  entities,
  today,
}: {
  categoryOptions: { label: string; value: string }[];
  clients: ClientOption[];
  defaultClientId?: string;
  entities: ClientEntityOption[];
  today: string;
}) {
  const [kind, setKind] = useState<CreateKind>("reminder");
  // Só cliente que aceita cobrança: na ficha de um cliente inativo ou bloqueado o formulário de
  // cobrança não aparece, e o atalho levaria a uma tela sem o que fazer.
  const billableClients = clients.filter((client) => isBillableClientStatus(client.status));
  const [chargeClient, setChargeClient] = useState(
    billableClients.some((client) => client.id === defaultClientId) ? defaultClientId! : "",
  );

  return (
    <div className="grid gap-4">
      <div aria-label="O que você quer criar" className="filter-pills" role="group">
        {kinds.map((option) => (
          <button
            aria-pressed={kind === option.value}
            key={option.value}
            onClick={() => setKind(option.value)}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>

      {kind === "reminder" ? (
        <ManualAlertForm clients={clients} defaultClientId={defaultClientId} today={today} />
      ) : null}

      {kind === "expense" ? (
        <>
          <p className="helper-note" role="note">
            <Icon className="size-4" name="info" />
            <span>
              A despesa é salva em Despesas e aparece aqui no radar com o botão Pagar, sem precisar
              de um lembrete à parte.
            </span>
          </p>
          <ExpenseForm
            categoryOptions={categoryOptions}
            clients={clients}
            defaults={defaultClientId ? { clientId: defaultClientId } : undefined}
            entities={entities}
          />
        </>
      ) : null}

      {kind === "charge" ? (
        <div className="grid gap-3">
          <p className="helper-note" role="note">
            <Icon className="size-4" name="info" />
            <span>
              Cobranças ficam na ficha do cliente, junto dos serviços e empresas dele. Escolha o
              cliente e continue por lá: o formulário de cobrança avulsa já abre pronto.
            </span>
          </p>
          {billableClients.length ? null : (
            <p className="helper-note" role="status">
              <Icon className="size-4" name="info" />
              <span>Nenhum cliente aceita cobrança agora. Ajuste a situação em Clientes.</span>
            </p>
          )}
          <SelectField
            defaultValue={chargeClient}
            label="Cliente"
            name="chargeClientId"
            onValueChange={setChargeClient}
            options={billableClients.map((client) => ({ label: client.name, value: client.id }))}
            placeholder="Escolha o cliente…"
          />
          {chargeClient ? (
            <Link
              className="button button--primary justify-self-start"
              href={`/clientes/${chargeClient}?action=new-charge#nova-cobranca-avulsa` as Route}
            >
              Continuar na ficha do cliente <Icon className="size-4 rotate-180" name="arrow-left" />
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
