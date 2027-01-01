"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { Form } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { MoneyField } from "@/components/ui/money-field";
import { formatCurrency } from "@/features/mvp/format";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { moveMoney, setDestinationActive, updateDestination } from "./actions";
import { DestinationFields, type DestinationDefaults } from "./planning-forms";

export type EditableDestination = DestinationDefaults & {
  active: boolean;
  heldCents: number;
  id: string;
};

type Dialog = "deposit" | "edit" | "withdraw";

export function DestinationActions({
  availableCents,
  destination,
  requestId,
}: {
  availableCents: number;
  destination: EditableDestination;
  requestId: string;
}) {
  const [open, setOpen] = useState<Dialog | null>(null);
  const close = () => setOpen(null);

  return (
    <div className="destination-card__actions">
      <button
        aria-label={`Guardar em ${destination.name}`}
        className="button button--secondary button--small"
        disabled={availableCents <= 0}
        onClick={() => setOpen("deposit")}
        type="button"
      >
        Guardar
      </button>
      <button
        aria-label={`Retirar de ${destination.name}`}
        className="button button--ghost button--small"
        disabled={destination.heldCents <= 0}
        onClick={() => setOpen("withdraw")}
        type="button"
      >
        Retirar
      </button>
      <button
        aria-label={`Editar ${destination.name}`}
        className="button button--ghost button--small"
        onClick={() => setOpen("edit")}
        type="button"
      >
        <Icon className="size-4" name="edit" />
      </button>
      <Modal
        description={
          open === "withdraw"
            ? `Há ${formatCurrency(destination.heldCents / 100)} aqui. O valor volta a ficar disponível.`
            : `Disponível: ${formatCurrency(Math.max(availableCents, 0) / 100)}. Guardar não é gastar.`
        }
        icon="wallet"
        onClose={close}
        open={open === "deposit" || open === "withdraw"}
        title={
          open === "withdraw" ? `Retirar de ${destination.name}` : `Guardar em ${destination.name}`
        }
      >
        {open === "deposit" || open === "withdraw" ? (
          <MoveForm
            destinationId={destination.id}
            direction={open}
            onCancel={close}
            requestId={requestId}
          />
        ) : null}
      </Modal>
      <Modal
        icon="edit"
        onClose={close}
        open={open === "edit"}
        title={`Editar ${destination.name}`}
      >
        {open === "edit" ? <EditForm destination={destination} onCancel={close} /> : null}
      </Modal>
    </div>
  );
}

function MoveForm({
  destinationId,
  direction,
  onCancel,
  requestId,
}: {
  destinationId: string;
  direction: "deposit" | "withdraw";
  onCancel: () => void;
  requestId: string;
}) {
  // O mesmo código vale até fechar: reenviar por engano não guarda duas vezes.
  const [request] = useState(requestId);
  const [state, formAction] = useActionState(moveMoney, initialActionState);
  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <input name="requestId" type="hidden" value={request} />
      <input name="destinationId" type="hidden" value={destinationId} />
      <input name="direction" type="hidden" value={direction} />
      <MoneyField
        defaultValue={submittedValues(state).text("amount")}
        label="Valor"
        name="amount"
        required
      />
      <div className="modal-panel__actions -mx-[1.15rem] mt-1 -mb-[0.35rem]">
        <button className="modal-cancel" onClick={onCancel} type="button">
          Voltar
        </button>
        <SubmitButton idleLabel={direction === "withdraw" ? "Retirar" : "Guardar"} />
      </div>
    </Form>
  );
}

function EditForm({
  destination,
  onCancel,
}: {
  destination: EditableDestination;
  onCancel: () => void;
}) {
  const [state, formAction] = useActionState(updateDestination, initialActionState);
  return (
    <div className="grid gap-4">
      <Form action={formAction} className="grid gap-4" state={state}>
        <input name="id" type="hidden" value={destination.id} />
        <input name="kind" type="hidden" value={destination.kind} />
        <DestinationFields defaults={destination} state={state} />
        <div className="modal-panel__actions -mx-[1.15rem] mt-1 -mb-[0.35rem]">
          <button className="modal-cancel" onClick={onCancel} type="button">
            Voltar
          </button>
          <SubmitButton idleLabel="Salvar" />
        </div>
      </Form>
      {destination.kind === "bills" ? null : <ActiveToggle destination={destination} />}
    </div>
  );
}

export function ActiveToggle({
  destination,
}: {
  destination: Pick<EditableDestination, "active" | "heldCents" | "id" | "name">;
}) {
  return (
    <form action={setDestinationActive} className="planning-toggle">
      <input name="id" type="hidden" value={destination.id} />
      <input name="active" type="hidden" value={String(!destination.active)} />
      <button
        aria-label={`${destination.active ? "Desativar" : "Ativar"} ${destination.name}`}
        className="button button--ghost button--small"
        disabled={destination.active && destination.heldCents > 0}
        type="submit"
      >
        {destination.active ? "Desativar destino" : "Ativar"}
      </button>
      {destination.active && destination.heldCents > 0 ? (
        <small>Retire o dinheiro antes de desativar.</small>
      ) : null}
    </form>
  );
}
