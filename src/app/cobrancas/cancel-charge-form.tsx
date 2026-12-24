"use client";

import { useState } from "react";

import { cancelCharge } from "@/app/_actions/mvp";
import { TextField, ToggleCard } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { SelectField } from "@/components/ui/select-field";
import { cancellationReasons } from "@/features/mvp/schemas";

const options = cancellationReasons.map(([value, label]) => ({ label, value }));
const presetText = new Map<string, string>(
  cancellationReasons.map(([value, label]) => [value, label]),
);

/**
 * Cancelar sempre pede motivo: meses depois, "cancelada" sozinha não explica nada. Cobrança
 * gerada por serviço oferece criar a do próximo ciclo, marcada por padrão: sem ela o serviço
 * seguia ativo sem nada a receber.
 */
export function CancelChargeForm({
  chargeId,
  description,
  fromService = false,
  returnTo,
}: {
  chargeId: string;
  description: string;
  fromService?: boolean;
  returnTo: string;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState(cancellationReasons[0][0] as string);
  const [reason, setReason] = useState(presetText.get(cancellationReasons[0][0]) ?? "");

  const chooseCode = (next: string) => {
    setCode(next);
    setReason(next === "other" ? "" : (presetText.get(next) ?? ""));
  };

  const close = () => setOpen(false);

  return (
    <>
      <button className="service-action" onClick={() => setOpen(true)} type="button">
        <Icon className="size-4" name="x" /> Cancelar
      </button>
      <Modal
        description="A cobrança deixa de ser esperada, mas continua no histórico com o motivo registrado."
        icon="x"
        onClose={close}
        open={open}
        title={`Cancelar ${description}`}
      >
        <Form action={cancelCharge} className="grid gap-4" id={`cancel-${chargeId}`}>
          <input name="id" type="hidden" value={chargeId} />
          <input name="returnTo" type="hidden" value={returnTo} />
          <SelectField
            label="Motivo do cancelamento"
            name="code"
            onValueChange={chooseCode}
            options={options}
            value={code}
          />
          <TextField
            label={code === "other" ? "Explique o motivo" : "Detalhe (você pode ajustar)"}
            maxLength={500}
            minLength={code === "other" ? 4 : 2}
            multiline
            name="reason"
            onValueChange={setReason}
            placeholder="Ex.: cliente pediu para pausar o contrato em agosto"
            required
            value={reason}
          />
          {fromService ? (
            <>
              <input name="scheduleNextField" type="hidden" value="1" />
              <ToggleCard
                defaultChecked
                description="Vale quando esta é a cobrança atual de um serviço recorrente ativo. Desmarque se o serviço não deve continuar."
                name="scheduleNext"
                title="Criar a cobrança do próximo ciclo"
              />
            </>
          ) : null}
          <div className="modal-panel__actions -mx-[1.15rem] mt-1 -mb-[0.35rem]">
            <button className="modal-cancel" onClick={close} type="button">
              Voltar
            </button>
            <button className="modal-confirm modal-confirm--danger" type="submit">
              Cancelar cobrança
            </button>
          </div>
        </Form>
      </Modal>
    </>
  );
}
