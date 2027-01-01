"use client";

import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import { renewDomain } from "@/app/_actions/mvp";
import { blockedForGuest } from "@/components/guest-guard";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { ToggleCard } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { domainRenewalYears } from "@/features/domains/domain-status";
import { formatDatePtBr } from "@/features/mvp/format";
import { centsToDisplay } from "@/features/mvp/money";
import { addBillingPeriod } from "@/features/mvp/recurrence";

const yearOptions = domainRenewalYears.map((years) => ({
  label: years === 1 ? "1 ano" : `${years} anos`,
  value: String(years),
}));

/**
 * "Registrar renovação": quantos anos foram pagos e, se houver custo, a opção de lançar a
 * renovação como despesa paga. A nova data aparece antes de confirmar, e o lançamento financeiro
 * só acontece com a caixa marcada.
 */
export function DomainRenewDialog({
  costCents,
  domain,
  expenseExists = false,
  expiresOn,
  id,
  returnTo,
}: {
  costCents: number | null;
  domain: string;
  /** O vencimento atual já tem despesa de renovação: lançar outra contaria em dobro. */
  expenseExists?: boolean;
  expiresOn: string;
  id: string;
  returnTo: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [years, setYears] = useState(1);
  const [registerExpense, setRegisterExpense] = useState(false);
  const newDate = addBillingPeriod(expiresOn, "annual", years);
  const hasCost = costCents !== null && costCents > 0;

  return (
    <form action={renewDomain} ref={formRef}>
      <input name="id" type="hidden" value={id} />
      <input name="returnTo" type="hidden" value={returnTo} />
      <input name="expiresOn" type="hidden" value={expiresOn} />
      <input name="years" type="hidden" value={years} />
      {registerExpense && hasCost ? (
        <input name="registerExpense" type="hidden" value="on" />
      ) : null}
      <button
        className="service-action"
        onClick={() => {
          if (blockedForGuest()) return;
          setYears(1);
          setRegisterExpense(false);
          setOpen(true);
        }}
        type="button"
      >
        <Icon className="size-4" name="refresh" /> Registrar renovação
      </button>
      <RenewModal
        costCents={hasCost ? costCents : null}
        domain={domain}
        expenseExists={expenseExists}
        expiresOn={expiresOn}
        newDate={newDate}
        onClose={() => setOpen(false)}
        onConfirm={() => formRef.current?.requestSubmit()}
        onRegisterExpense={setRegisterExpense}
        onYears={setYears}
        open={open}
        registerExpense={registerExpense}
        years={years}
      />
    </form>
  );
}

/** Separado para ler `useFormStatus` do formulário acima e fechar quando o envio terminar. */
function RenewModal({
  costCents,
  domain,
  expenseExists,
  expiresOn,
  newDate,
  onClose,
  onConfirm,
  onRegisterExpense,
  onYears,
  open,
  registerExpense,
  years,
}: {
  costCents: number | null;
  domain: string;
  expenseExists: boolean;
  expiresOn: string;
  newDate: string;
  onClose: () => void;
  onConfirm: () => void;
  onRegisterExpense: (value: boolean) => void;
  onYears: (value: number) => void;
  open: boolean;
  registerExpense: boolean;
  years: number;
}) {
  const { pending } = useFormStatus();
  const [submitting, setSubmitting] = useState(false);
  const [sawPending, setSawPending] = useState(false);
  // Mesmo padrão do ConfirmDialog: a action termina na própria página, então o diálogo
  // fecha quando o envio acaba em vez de ficar em "Registrando…".
  if (pending && !sawPending) setSawPending(true);
  if (!pending && sawPending) {
    setSawPending(false);
    if (submitting) {
      setSubmitting(false);
      onClose();
    }
  }

  return (
    <Modal
      description={`O vencimento passa de ${formatDatePtBr(expiresOn)} para ${formatDatePtBr(newDate)} e os alertas acompanham a nova data.`}
      icon="refresh"
      onClose={() => {
        if (!submitting) onClose();
      }}
      open={open}
      title={`Registrar a renovação de ${domain}`}
      footer={
        <>
          <button className="modal-cancel" disabled={submitting} onClick={onClose} type="button">
            Voltar
          </button>
          <button
            className="modal-confirm"
            disabled={submitting}
            onClick={() => {
              setSubmitting(true);
              onConfirm();
            }}
            type="button"
          >
            {submitting ? "Registrando…" : "Registrar renovação"}
          </button>
        </>
      }
    >
      {open ? (
        <ChoiceChips
          defaultValue={String(years)}
          label="Renovado por"
          name="renewal-years-choice"
          onValueChange={(value) => onYears(Number(value))}
          options={yearOptions}
        />
      ) : null}
      {expenseExists ? (
        <p className="text-muted text-sm">
          A despesa desta renovação já está em Despesas. Aqui muda só o vencimento do domínio.
        </p>
      ) : costCents !== null ? (
        <ToggleCard
          checked={registerExpense}
          description={`${centsToDisplay(costCents * years)} entram em Despesas como pagos hoje, na categoria Domínios.`}
          onCheckedChange={onRegisterExpense}
          title="Lançar a renovação como despesa"
        />
      ) : (
        <p className="text-muted text-sm">
          Cadastre o custo do domínio para poder lançar a renovação em Despesas.
        </p>
      )}
    </Modal>
  );
}
