import type { Metadata } from "next";

import { AccountShell } from "@/app/_components/account-shell";
import { SettingsTabs } from "@/app/_components/settings-tabs";
import { Icon } from "@/components/ui/icon";
import { StatusToast } from "@/components/ui/toaster";
import { getServerEnvironment } from "@/config/env/server";
import { maxActiveApiKeys } from "@/features/api-keys/keys";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { ApiKeyList } from "./api-key-list";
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
    // Ativas primeiro (sem data de revogação): muitas revogadas não empurram uma ativa para fora.
    .order("revoked_at", { ascending: false, nullsFirst: true })
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = keys ?? [];
  const active = rows.filter((key) => !key.revoked_at).length;
  const configured = apiConfigured();
  const disabledReason = context.guest
    ? "No modo visitante não é possível criar chaves."
    : !configured
      ? "A API ainda não foi ligada no servidor. Fale com o suporte para ativar."
      : active >= maxActiveApiKeys
        ? `Já há ${maxActiveApiKeys} chaves ativas. Revogue uma que não esteja em uso.`
        : null;
  const feedback = query.status ? statusMessages[query.status] : undefined;

  return (
    <AccountShell
      description="Deixe outro programa enviar os relatórios dos clientes para cá."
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
                  Cada programa usa a sua. Ela só permite importar relatórios e anexar o PDF.{" "}
                  <a
                    className="text-brand-strong font-bold underline"
                    href="https://github.com/RDEsley/Fate-Light/blob/main/docs/reports/README.md#api"
                    rel="noreferrer"
                    target="_blank"
                  >
                    Ver como usar
                  </a>
                </p>
              </div>
            </div>
            <CreateApiKeyForm disabledReason={disabledReason} />
          </section>

          {error || rows.length ? (
            <section aria-labelledby="api-key-list" className="panel-card grid gap-3">
              <div className="section-heading">
                <span className="section-heading__icon bg-violet-soft text-violet">
                  <Icon name="shield" />
                </span>
                <div>
                  <h2 id="api-key-list">Suas chaves</h2>
                  <p>
                    {error
                      ? "Não foi possível carregar as chaves agora. Recarregue a página em instantes."
                      : `Ativas: ${active} de até ${maxActiveApiKeys}.`}
                  </p>
                </div>
              </div>
              {error ? null : <ApiKeyList keys={rows} timeZone={context.workspaceTimezone} />}
            </section>
          ) : null}
        </div>
      </div>
    </AccountShell>
  );
}
