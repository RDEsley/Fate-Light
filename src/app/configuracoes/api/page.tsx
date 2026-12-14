import type { Metadata } from "next";

import { AccountShell } from "@/app/_components/account-shell";
import { SettingsTabs } from "@/app/_components/settings-tabs";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { StatusToast } from "@/components/ui/toaster";
import { getServerEnvironment } from "@/config/env/server";
import { maxActiveApiKeys } from "@/features/api-keys/keys";
import { formatDateTimePtBr } from "@/features/mvp/format";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { revokeApiKey } from "./actions";
import { CreateApiKeyForm } from "./create-api-key-form";

export const metadata: Metadata = { title: "Chaves de API" };

const statusMessages: Record<string, { message: string; tone: "error" | "success" }> = {
  guest: { message: "No modo visitante as configurações são somente leitura.", tone: "error" },
  invalid: { message: "Chave não identificada. Recarregue a página.", tone: "error" },
  "revoke-error": { message: "Não foi possível revogar a chave. Tente de novo.", tone: "error" },
  revoked: { message: "Chave revogada. Ela não funciona mais.", tone: "success" },
};

/** Ambiente incompleto não derruba a página: só desliga a criação de chaves. */
function apiConfigured() {
  try {
    return Boolean(getServerEnvironment().API_KEY_PEPPER);
  } catch {
    return false;
  }
}

/**
 * Chaves de API do workspace (ADR-0040). Hoje servem à importação de relatórios pelo agente
 * (ADR-0038, fase 2). A chave aparece uma vez, ao criar; a lista mostra só o prefixo.
 */
export default async function ApiKeysPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const [query, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  const { data: keys, error } = await context.supabase
    .from("api_keys")
    .select("id, name, prefix, created_at, last_used_at, revoked_at")
    .eq("workspace_id", context.workspaceId)
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = keys ?? [];
  const active = rows.filter((key) => !key.revoked_at).length;
  const configured = apiConfigured();
  const disabledReason = context.guest
    ? "No modo visitante não é possível criar chaves."
    : !configured
      ? "A API ainda não está configurada neste ambiente (falta o pepper das chaves no servidor)."
      : active >= maxActiveApiKeys
        ? `Já há ${maxActiveApiKeys} chaves ativas. Revogue uma que não esteja em uso.`
        : null;
  const feedback = query.status ? statusMessages[query.status] : undefined;
  const timeZone = context.workspaceTimezone;

  return (
    <AccountShell
      description="Chaves para o agente de relatórios enviar números e o PDF sem usar a tela."
      title="Chaves de API"
    >
      {feedback ? <StatusToast message={feedback.message} tone={feedback.tone} /> : null}
      <div className="settings-layout">
        <aside className="settings-layout__nav">
          <SettingsTabs />
        </aside>

        <div className="settings-layout__content grid gap-4">
          <section aria-labelledby="api-key-create" className="panel-card grid gap-3">
            <div className="section-heading">
              <span className="section-heading__icon bg-brand-soft text-brand-strong">
                <Icon name="link" />
              </span>
              <div>
                <h2 id="api-key-create">Nova chave</h2>
                <p>
                  Permite importar relatórios e anexar o PDF deste workspace. Envie no cabeçalho
                  Authorization: Bearer.
                </p>
              </div>
            </div>
            <CreateApiKeyForm disabledReason={disabledReason} />
          </section>

          <section aria-labelledby="api-key-list" className="panel-card grid gap-3">
            <h2 className="font-black" id="api-key-list">
              Chaves do workspace
            </h2>
            {error ? (
              <p className="helper-note" role="status">
                <Icon className="size-4" name="info" />
                Não foi possível carregar as chaves agora. Recarregue a página em instantes.
              </p>
            ) : rows.length ? (
              <ul className="api-key-list">
                {rows.map((key) => (
                  <li
                    className="api-key-list__item"
                    data-revoked={key.revoked_at ? "true" : undefined}
                    key={key.id}
                  >
                    <span className="min-w-0">
                      <strong>{key.name}</strong> <code>{key.prefix}_…</code>
                      <span className="api-key-list__meta">
                        Criada em {formatDateTimePtBr(key.created_at, timeZone)} ·{" "}
                        {key.last_used_at
                          ? `último uso em ${formatDateTimePtBr(key.last_used_at, timeZone)}`
                          : "nunca usada"}
                        {key.revoked_at
                          ? ` · revogada em ${formatDateTimePtBr(key.revoked_at, timeZone)}`
                          : ""}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="api-key-list__state">
                        {key.revoked_at ? "Revogada" : "Ativa"}
                      </span>
                      {key.revoked_at ? null : (
                        <form action={revokeApiKey}>
                          <input name="keyId" type="hidden" value={key.id} />
                          <ConfirmDialog
                            className="button button--secondary button--small"
                            confirmLabel="Revogar chave"
                            confirmation="Quem usa esta chave para de conseguir importar na hora. Não há como desfazer: para voltar, crie outra chave."
                            label="Revogar"
                            title={`Revogar a chave ${key.name}`}
                            triggerLabel={`Revogar a chave ${key.name}`}
                          />
                        </form>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted text-sm">Nenhuma chave criada ainda.</p>
            )}
          </section>
        </div>
      </div>
    </AccountShell>
  );
}
