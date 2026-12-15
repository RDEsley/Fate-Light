"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";

import { PasswordRevealField } from "@/app/(auth)/_components/password-reveal-field";
import { SubmitButton } from "@/app/_components/submit-button";
import { TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Icon, type IconName } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { pushToast } from "@/components/ui/toast-store";
import { submittedValues } from "@/lib/forms/action-state";

import {
  createPlatformRecoveryLink,
  createPlatformUser,
  deletePlatformUser,
  setPlatformUserPassword,
  setPlatformUserStatus,
  updatePlatformUser,
  type AdminActionState,
} from "./actions";

const idle: AdminActionState = { status: "idle" };

export type AdminUserSummary = {
  blocked: boolean;
  canDeleteNow: boolean;
  email: string;
  fullName: string;
  hasProfile: boolean;
  isSelf: boolean;
  phone: string;
  userId: string;
};

type Dialog = "delete" | "edit" | "password" | "status" | null;

/** Ações de uma conta. Cada uma abre um diálogo curto, pede o motivo e registra o evento. */
export function AdminUserActions({ user }: { user: AdminUserSummary }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);

  return (
    <div className="record-actions">
      <ActionButton icon="edit" label="Editar" onClick={() => setDialog("edit")} />
      <ActionButton icon="settings" label="Senha e acesso" onClick={() => setDialog("password")} />
      {user.isSelf ? null : (
        <>
          {user.hasProfile ? (
            <ActionButton
              icon={user.blocked ? "check-circle" : "pause"}
              label={user.blocked ? "Liberar" : "Bloquear"}
              onClick={() => setDialog("status")}
            />
          ) : null}
          <ActionButton danger icon="trash" label="Excluir" onClick={() => setDialog("delete")} />
        </>
      )}

      {dialog === "edit" ? <EditDialog onClose={close} user={user} /> : null}
      {dialog === "password" ? <PasswordDialog onClose={close} user={user} /> : null}
      {dialog === "status" ? <StatusDialog onClose={close} user={user} /> : null}
      {dialog === "delete" ? <DeleteDialog onClose={close} user={user} /> : null}
    </div>
  );
}

function ActionButton({
  danger = false,
  icon,
  label,
  onClick,
}: {
  danger?: boolean;
  icon: IconName;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={`service-action${danger ? " service-action--danger" : ""}`}
      onClick={onClick}
      type="button"
    >
      <Icon name={icon} />
      {label}
    </button>
  );
}

/** Fecha o diálogo quando a ação dá certo; o aviso de sucesso sai pelo próprio `<Form>`. */
function useCloseOnSuccess(state: AdminActionState, onClose: () => void, keepOpen = false) {
  useEffect(() => {
    if (state.status === "success" && !keepOpen) onClose();
  }, [keepOpen, onClose, state]);
}

function DialogFooter({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="modal-panel__actions -mx-[1.15rem] mt-1 -mb-[0.35rem]">
      <button className="modal-cancel" onClick={onClose} type="button">
        Voltar
      </button>
      {children}
    </div>
  );
}

function ReasonField({ defaultValue, hint }: { defaultValue: string; hint: string }) {
  return (
    <TextField
      defaultValue={defaultValue}
      hint={hint}
      label="Motivo"
      maxLength={500}
      minLength={3}
      multiline
      name="reason"
      required
      rows={2}
    />
  );
}

function EditDialog({ onClose, user }: { onClose: () => void; user: AdminUserSummary }) {
  const [state, action] = useActionState(updatePlatformUser, idle);
  const sent = submittedValues(state);
  useCloseOnSuccess(state, onClose);
  return (
    <Modal icon="edit" onClose={onClose} open title={`Editar ${user.fullName || user.email}`}>
      <Form action={action} className="grid gap-3" state={state}>
        <input name="userId" type="hidden" value={user.userId} />
        {user.hasProfile ? (
          <>
            <TextField
              autoComplete="off"
              defaultValue={sent.text("fullName", user.fullName)}
              label="Nome"
              maxLength={120}
              minLength={2}
              name="fullName"
              required
            />
            <TextField
              autoComplete="off"
              defaultValue={sent.text("phone", user.phone)}
              inputMode="tel"
              label="Telefone"
              maxLength={32}
              name="phone"
              optional
            />
          </>
        ) : (
          <>
            <input name="hasProfile" type="hidden" value="0" />
            <p className="helper-note">
              <Icon className="size-4" name="info" />
              Nome e telefone chegam quando a pessoa concluir o cadastro.
            </p>
          </>
        )}
        <TextField
          autoComplete="off"
          defaultValue={sent.text("email", user.email)}
          hint="O novo e-mail já entra confirmado. A pessoa passa a entrar com ele."
          label="E-mail de acesso"
          maxLength={254}
          name="email"
          required
          type="email"
        />
        <ReasonField defaultValue={sent.text("reason")} hint="Fica na trilha de auditoria." />
        <DialogFooter onClose={onClose}>
          <SubmitButton idleLabel="Salvar" pendingLabel="Salvando…" />
        </DialogFooter>
      </Form>
    </Modal>
  );
}

function PasswordDialog({ onClose, user }: { onClose: () => void; user: AdminUserSummary }) {
  const [mode, setMode] = useState<"link" | "set">("link");
  const [linkState, linkAction] = useActionState(createPlatformRecoveryLink, idle);
  const [setState, setAction] = useActionState(setPlatformUserPassword, idle);
  useCloseOnSuccess(setState, onClose);
  const link = linkState.status === "success" ? linkState.recoveryLink : undefined;

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      pushToast({ group: "form", message: "Link copiado.", tone: "success" });
    } catch {
      pushToast({ group: "form", message: "Selecione o link e copie.", tone: "error" });
    }
  };

  return (
    <Modal description={user.email} icon="settings" onClose={onClose} open title="Senha e acesso">
      <div aria-label="Como trocar a senha" className="filter-pills mb-3" role="group">
        <button aria-pressed={mode === "link"} onClick={() => setMode("link")} type="button">
          Link para a pessoa criar a senha
        </button>
        <button aria-pressed={mode === "set"} onClick={() => setMode("set")} type="button">
          Definir senha provisória
        </button>
      </div>

      {mode === "link" ? (
        link ? (
          <div className="api-key-reveal" role="status">
            <p className="api-key-reveal__title">
              <Icon className="size-4" name="alert" /> Envie este link só para a pessoa
            </p>
            <p className="text-muted text-sm">
              Vale uma vez e por pouco tempo. Quem abre o link entra na conta: não abra no seu
              navegador.
            </p>
            <div className="api-key-reveal__row">
              <code className="api-key-reveal__key" tabIndex={0}>
                {link}
              </code>
              <button
                className="button button--secondary button--small"
                onClick={() => copy(link)}
                type="button"
              >
                <Icon className="size-4" name="copy" /> Copiar
              </button>
            </div>
          </div>
        ) : (
          <Form action={linkAction} className="grid gap-3" state={linkState}>
            <input name="userId" type="hidden" value={user.userId} />
            <p className="text-muted text-sm">
              Recomendado: a pessoa cria a própria senha e você nunca a conhece.
            </p>
            <ReasonField
              defaultValue={submittedValues(linkState).text("reason")}
              hint="Por exemplo: esqueceu a senha e pediu ajuda pelo WhatsApp."
            />
            <DialogFooter onClose={onClose}>
              <SubmitButton idleLabel="Gerar link" pendingLabel="Gerando…" />
            </DialogFooter>
          </Form>
        )
      ) : (
        <Form action={setAction} className="grid gap-3" state={setState}>
          <input name="userId" type="hidden" value={user.userId} />
          <PasswordRevealField
            autoComplete="new-password"
            hint="De 8 a 72 caracteres. Peça para a pessoa trocar em Perfil depois de entrar."
            id={`admin-password-${user.userId}`}
            label="Nova senha"
            name="password"
          />
          <PasswordRevealField
            autoComplete="new-password"
            id={`admin-password-confirm-${user.userId}`}
            label="Repita a senha"
            name="confirmPassword"
          />
          <ReasonField
            defaultValue={submittedValues(setState).text("reason")}
            hint="Fica na trilha de auditoria."
          />
          <DialogFooter onClose={onClose}>
            <SubmitButton idleLabel="Trocar senha" pendingLabel="Trocando…" />
          </DialogFooter>
        </Form>
      )}
    </Modal>
  );
}

function StatusDialog({ onClose, user }: { onClose: () => void; user: AdminUserSummary }) {
  const [state, action] = useActionState(setPlatformUserStatus, idle);
  useCloseOnSuccess(state, onClose);
  const blocking = !user.blocked;
  return (
    <Modal
      description={
        blocking
          ? "A pessoa sai na hora e não consegue entrar até ser liberada. Nada é apagado."
          : "A pessoa volta a entrar normalmente."
      }
      icon={blocking ? "pause" : "check-circle"}
      onClose={onClose}
      open
      title={`${blocking ? "Bloquear" : "Liberar"} ${user.fullName || user.email}`}
      tone={blocking ? "danger" : "default"}
    >
      <Form action={action} className="grid gap-3" state={state}>
        <input name="userId" type="hidden" value={user.userId} />
        <input name="status" type="hidden" value={blocking ? "suspended" : "active"} />
        <ReasonField
          defaultValue={submittedValues(state).text("reason")}
          hint="Fica na trilha de auditoria."
        />
        <DialogFooter onClose={onClose}>
          <SubmitButton
            idleLabel={blocking ? "Bloquear conta" : "Liberar conta"}
            pendingLabel="Salvando…"
          />
        </DialogFooter>
      </Form>
    </Modal>
  );
}

function DeleteDialog({ onClose, user }: { onClose: () => void; user: AdminUserSummary }) {
  const [state, action] = useActionState(deletePlatformUser, idle);
  const sent = submittedValues(state);
  useCloseOnSuccess(state, onClose);
  return (
    <Modal
      description={
        user.canDeleteNow
          ? "A conta não concluiu o cadastro: ela é apagada agora, sem volta."
          : "A conta tem empresa e registros financeiros. Ela é bloqueada agora e a exclusão fica agendada, como no pedido feito pelo próprio usuário."
      }
      icon="trash"
      onClose={onClose}
      open
      title={`Excluir ${user.fullName || user.email}`}
      tone="danger"
    >
      <Form action={action} className="grid gap-3" state={state}>
        <input name="userId" type="hidden" value={user.userId} />
        <ReasonField defaultValue={sent.text("reason")} hint="Fica na trilha de auditoria." />
        <TextField
          autoComplete="off"
          defaultValue={sent.text("confirmation")}
          hint="Digite EXCLUIR, em maiúsculas."
          label="Confirmação"
          name="confirmation"
          required
        />
        <DialogFooter onClose={onClose}>
          <SubmitButton
            idleLabel={user.canDeleteNow ? "Excluir conta" : "Bloquear e agendar exclusão"}
            pendingLabel="Excluindo…"
            variant="danger"
          />
        </DialogFooter>
      </Form>
    </Modal>
  );
}

/** "Nova conta": e-mail já confirmado e senha provisória; nome e empresa vêm no 1º acesso. */
export function CreateUserButton() {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(createPlatformUser, idle);
  const sent = submittedValues(state);
  const close = () => setOpen(false);
  useCloseOnSuccess(state, close);
  return (
    <>
      <button className="button button--primary" onClick={() => setOpen(true)} type="button">
        <Icon className="size-4" name="plus" /> Nova conta
      </button>
      <Modal
        description="A pessoa entra com este e-mail e a senha provisória, e no primeiro acesso informa o nome e a empresa."
        icon="user"
        onClose={close}
        open={open}
        title="Nova conta"
      >
        <Form action={action} className="grid gap-3" state={state}>
          <TextField
            autoComplete="off"
            defaultValue={sent.text("email")}
            label="E-mail"
            maxLength={254}
            name="email"
            required
            type="email"
          />
          <PasswordRevealField
            autoComplete="new-password"
            hint="De 8 a 72 caracteres. Envie por um canal seguro e peça para trocar."
            id="admin-create-password"
            label="Senha provisória"
            name="password"
          />
          <ReasonField
            defaultValue={sent.text("reason")}
            hint="Por exemplo: cliente novo da Fate Eight."
          />
          <DialogFooter onClose={close}>
            <SubmitButton idleLabel="Criar conta" pendingLabel="Criando…" />
          </DialogFooter>
        </Form>
      </Modal>
    </>
  );
}
