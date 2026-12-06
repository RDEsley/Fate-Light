"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CheckboxField, FormActions, TextField } from "@/components/ui/field";
import { FileField } from "@/components/ui/file-field";
import { Form } from "@/components/ui/form";
import { DateField } from "@/components/ui/form-controls";
import { Icon } from "@/components/ui/icon";
import { contractReminderLeadDays, contractStatus } from "@/features/clients/contracts";
import { maxFiscalDocumentBytes } from "@/features/documents/fiscal-document";
import { formatDatePtBr } from "@/features/mvp/format";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import {
  archiveClientContract,
  createClientContract,
  downloadContractDocument,
  updateClientContract,
} from "./contract-actions";

export type ClientContract = {
  autoRenews: boolean;
  endsOn: string | null;
  hasDocument: boolean;
  id: string;
  minimumTerm: string | null;
  notes: string | null;
  startsOn: string;
  terminationFee: string | null;
  title: string;
};

const statusChip = {
  active: { className: "entity-chip", label: "Vigente" },
  ended: { className: "entity-chip entity-chip--muted", label: "Encerrado" },
  ending: { className: "entity-chip entity-chip--warning", label: "Termina em breve" },
  open: { className: "entity-chip", label: "Sem data de fim" },
} as const;

function ContractForm({
  clientId,
  contract,
  onCancel,
}: {
  clientId: string;
  contract?: ClientContract;
  onCancel: () => void;
}) {
  const [state, formAction] = useActionState(
    contract ? updateClientContract : createClientContract,
    initialActionState,
  );
  const sent = submittedValues(state);
  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <input name="clientId" type="hidden" value={clientId} />
      {contract ? <input name="contractId" type="hidden" value={contract.id} /> : null}
      <div className="form-grid sm:grid-cols-2">
        <TextField
          className="sm:col-span-2"
          defaultValue={sent.text("title", contract?.title ?? "Contrato")}
          label="Nome do contrato"
          maxLength={120}
          minLength={2}
          name="title"
          placeholder="Ex.: Gestão de redes sociais"
          required
        />
        <DateField
          defaultValue={sent.text("startsOn", contract?.startsOn ?? "")}
          label="Início"
          name="startsOn"
          required
        />
        <DateField
          defaultValue={sent.text("endsOn", contract?.endsOn ?? "")}
          hint={`Com data de fim, um lembrete aparece em Alertas ${contractReminderLeadDays} dias antes.`}
          label="Fim"
          name="endsOn"
          optional
        />
        <TextField
          defaultValue={sent.text("minimumTerm", contract?.minimumTerm ?? "")}
          label="Prazo mínimo"
          maxLength={200}
          name="minimumTerm"
          optional
          placeholder="Ex.: 6 meses"
        />
        <TextField
          defaultValue={sent.text("terminationFee", contract?.terminationFee ?? "")}
          label="Multa por rescisão"
          maxLength={200}
          name="terminationFee"
          optional
          placeholder="Ex.: 1 mensalidade ou 20% do restante"
        />
      </div>
      <CheckboxField
        defaultChecked={
          state.status === "idle" ? (contract?.autoRenews ?? false) : sent.checkbox("autoRenews")
        }
        name="autoRenews"
      >
        Renova automaticamente
        <span className="text-muted block text-xs">
          O lembrete avisa antes da renovação, para conferir reajuste e condições.
        </span>
      </CheckboxField>
      <TextField
        defaultValue={sent.text("notes", contract?.notes ?? "")}
        label="Observações"
        maxLength={2000}
        multiline
        name="notes"
        optional
      />
      <FileField
        accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
        help={
          contract?.hasDocument
            ? "Já há um anexo. Escolha outro arquivo só para substituí-lo."
            : "PDF ou imagem de até 4 MB · acesso privado"
        }
        label="Anexo do contrato"
        maxBytes={maxFiscalDocumentBytes}
        name="document"
        optional
        tooLargeMessage="O anexo ultrapassa o limite de 4 MB."
      />
      <FormActions>
        <button className="button button--secondary" onClick={onCancel} type="button">
          Cancelar
        </button>
        <SubmitButton idleLabel={contract ? "Salvar contrato" : "Adicionar contrato"} />
      </FormActions>
    </Form>
  );
}

function ContractCard({
  clientId,
  contract,
  readOnly,
  today,
}: {
  clientId: string;
  contract: ClientContract;
  readOnly: boolean;
  today: string;
}) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <article className="entity-card entity-card--editing">
        <h3 className="font-black">Editar {contract.title}</h3>
        <ContractForm clientId={clientId} contract={contract} onCancel={() => setEditing(false)} />
      </article>
    );
  }
  const status = statusChip[contractStatus(contract.endsOn, today)];
  return (
    <article className="entity-card">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 font-black break-words">{contract.title}</h3>
        <span className={status.className}>{status.label}</span>
      </div>
      <p className="text-sm">
        {formatDatePtBr(contract.startsOn)}
        {contract.endsOn ? ` a ${formatDatePtBr(contract.endsOn)}` : " · sem data de fim"}
      </p>
      <div aria-label="Condições do contrato" className="entity-card__signals">
        {contract.autoRenews ? (
          <span>
            <Icon name="refresh" /> Renova sozinho
          </span>
        ) : null}
        {contract.minimumTerm ? (
          <span title="Prazo mínimo">
            <Icon name="calendar" /> Mínimo: {contract.minimumTerm}
          </span>
        ) : null}
        {contract.terminationFee ? (
          <span title="Multa por rescisão">
            <Icon name="alert" /> Multa: {contract.terminationFee}
          </span>
        ) : null}
      </div>
      {contract.notes ? <p className="text-muted text-xs">{contract.notes}</p> : null}
      <div className="entity-card__actions">
        {contract.hasDocument ? (
          <form action={downloadContractDocument}>
            <input name="clientId" type="hidden" value={clientId} />
            <input name="contractId" type="hidden" value={contract.id} />
            <button
              aria-label={`Baixar o anexo de ${contract.title}`}
              className="entity-card__action inline-flex items-center gap-1"
              type="submit"
            >
              <Icon className="size-3.5" name="paperclip" /> Anexo
            </button>
          </form>
        ) : null}
        {readOnly ? null : (
          <>
            <button
              aria-label={`Editar ${contract.title}`}
              className="entity-card__action"
              onClick={() => setEditing(true)}
              type="button"
            >
              Editar
            </button>
            <form action={archiveClientContract}>
              <input name="clientId" type="hidden" value={clientId} />
              <input name="contractId" type="hidden" value={contract.id} />
              <ConfirmDialog
                className="entity-card__action"
                confirmLabel="Arquivar contrato"
                confirmation="Ele sai da ficha. O registro e o anexo continuam guardados no histórico."
                icon="archive"
                label="Arquivar"
                title={`Arquivar ${contract.title}`}
                tone="default"
              />
            </form>
          </>
        )}
      </div>
    </article>
  );
}

/**
 * Contratos do cliente: vigência, prazo mínimo, multa, renovação e o anexo. O fim gera um
 * lembrete em Alertas com antecedência, para renovar ou encerrar sem susto.
 */
export function ClientContractsSection({
  clientId,
  contracts,
  readOnly,
  today,
  unavailable = false,
}: {
  clientId: string;
  contracts: ClientContract[];
  readOnly: boolean;
  today: string;
  /** A consulta falhou: avisar, em vez de mostrar "nenhum contrato" e um botão que falharia. */
  unavailable?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  if (unavailable) {
    return (
      <section className="panel-card mt-4" id="contratos">
        <h2 className="font-black">Contratos</h2>
        <p className="helper-note mt-3" role="status">
          <Icon className="size-4" name="info" />
          Não foi possível carregar os contratos agora. Recarregue a página em instantes.
        </p>
      </section>
    );
  }
  return (
    <section className="panel-card mt-4" id="contratos">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="section-heading">
          <span className="section-heading__icon bg-violet-soft text-violet">
            <Icon name="file" />
          </span>
          <div>
            <h2>Contratos</h2>
            <p>Vigência, condições e o documento assinado, com lembrete antes do fim.</p>
          </div>
        </div>
        {readOnly || adding ? null : (
          <button
            className="button button--secondary button--small"
            onClick={() => setAdding(true)}
            type="button"
          >
            <Icon className="size-4" name="plus" /> Adicionar contrato
          </button>
        )}
      </div>
      {adding ? (
        <div className="entity-card entity-card--editing mt-4">
          <h3 className="font-black">Novo contrato</h3>
          <ContractForm clientId={clientId} onCancel={() => setAdding(false)} />
        </div>
      ) : null}
      {contracts.length ? (
        <div className="entity-grid mt-4">
          {contracts.map((contract) => (
            <ContractCard
              clientId={clientId}
              contract={contract}
              key={contract.id}
              readOnly={readOnly}
              today={today}
            />
          ))}
        </div>
      ) : adding ? null : (
        <p className="text-muted mt-3 text-sm">Nenhum contrato cadastrado para este cliente.</p>
      )}
    </section>
  );
}
