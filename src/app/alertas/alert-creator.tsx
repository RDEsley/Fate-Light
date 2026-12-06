"use client";

import type { ExpenseCategoryOption } from "@/features/mvp/expense-categories";
import { useState } from "react";

import { ChargeClientPicker } from "@/app/cobrancas/charge-client-picker";
import { ExpenseForm } from "@/app/despesas/expense-form";
import type { ClientEntityOption, ClientOption } from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";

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
  categoryOptions: ExpenseCategoryOption[];
  clients: ClientOption[];
  defaultClientId?: string;
  entities: ClientEntityOption[];
  today: string;
}) {
  const [kind, setKind] = useState<CreateKind>("reminder");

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
        <ChargeClientPicker clients={clients} defaultClientId={defaultClientId} />
      ) : null}
    </div>
  );
}
