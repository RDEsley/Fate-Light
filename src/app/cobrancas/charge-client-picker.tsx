"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";

import type { ClientOption } from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";
import { SelectField } from "@/components/ui/select-field";
import { isBillableClientStatus } from "@/features/clients/status";

/**
 * Cobrança depende de serviço e empresa/marca do cliente, então quem cria fora da ficha só
 * escolhe o cliente e continua lá, com o formulário de cobrança avulsa já aberto. Usado em
 * Cobranças e na central de alertas, para os dois caminhos levarem ao mesmo formulário.
 */
export function ChargeClientPicker({
  clients,
  defaultClientId,
}: {
  clients: ClientOption[];
  defaultClientId?: string;
}) {
  // Só cliente que aceita cobrança: na ficha de um cliente inativo ou bloqueado o formulário de
  // cobrança não aparece, e o atalho levaria a uma tela sem o que fazer.
  const billableClients = clients.filter((client) => isBillableClientStatus(client.status));
  const [chargeClient, setChargeClient] = useState(
    billableClients.some((client) => client.id === defaultClientId) ? defaultClientId! : "",
  );

  return (
    <div className="grid gap-3">
      <p className="helper-note" role="note">
        <Icon className="size-4" name="info" />
        <span>
          Cobranças ficam na ficha do cliente, junto dos serviços e empresas dele. Escolha o cliente
          e continue por lá: o formulário de cobrança avulsa já abre pronto.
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
  );
}
