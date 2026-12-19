"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { pushToast } from "@/components/ui/toast-store";
import { submittedValues } from "@/lib/forms/action-state";

import { createApiKey, type ApiKeyCreateState } from "./actions";

const initialState: ApiKeyCreateState = { status: "idle" };

/**
 * Criação de chave. A chave inteira só existe na resposta desta ação: ela aparece aqui, com
 * botão de copiar, e some ao sair da página. O banco guarda só o HMAC.
 */
export function CreateApiKeyForm({ disabledReason }: { disabledReason: string | null }) {
  const [state, formAction] = useActionState(createApiKey, initialState);
  const sent = submittedValues(state);
  const [copied, setCopied] = useState<string | null>(null);
  const created = state.status === "success" ? state.created : undefined;

  const copy = async (key: string) => {
    try {
      await navigator.clipboard.writeText(key);
      setCopied(key);
      pushToast({ group: "form", message: "Chave copiada.", tone: "success" });
    } catch {
      pushToast({
        group: "form",
        message: "Selecione a chave e copie manualmente.",
        tone: "error",
      });
    }
  };

  return (
    <div className="grid gap-4">
      {created ? (
        <div className="api-key-reveal" role="status">
          <p className="api-key-reveal__title">
            <Icon className="size-4" name="alert" /> Copie a chave “{created.name}” agora
          </p>
          <p className="text-muted text-sm">
            Ela não aparece de novo. Guarde em um lugar seguro; se perder, revogue e crie outra.
          </p>
          <div className="api-key-reveal__row">
            <code aria-label="Chave de API criada" className="api-key-reveal__key" tabIndex={0}>
              {created.key}
            </code>
            <button
              className="button button--secondary button--small"
              onClick={() => copy(created.key)}
              type="button"
            >
              <Icon className="size-4" name={copied === created.key ? "check" : "copy"} />
              {copied === created.key ? "Copiada" : "Copiar"}
            </button>
          </div>
        </div>
      ) : null}

      <Form action={formAction} className="api-key-create" state={state}>
        <TextField
          defaultValue={sent.text("name")}
          label="Nome da chave"
          maxLength={60}
          minLength={2}
          name="name"
          placeholder="Ex.: Agente Google Ads"
          required
        />
        <SubmitButton
          disabled={Boolean(disabledReason)}
          idleLabel="Criar chave"
          pendingLabel="Criando…"
        />
      </Form>
      {disabledReason ? (
        <p className="helper-note" role="status">
          <Icon className="size-4" name="info" />
          {disabledReason}
        </p>
      ) : null}
    </div>
  );
}
