import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { formatDateTimePtBr } from "@/features/mvp/format";

import { revokeApiKey } from "./actions";

export type ApiKeyItem = {
  created_at: string;
  id: string;
  last_used_at: string | null;
  name: string;
  prefix: string;
  revoked_at: string | null;
};

/** Chaves ativas à vista; as revogadas só servem de registro e ficam recolhidas. */
export function ApiKeyList({ keys, timeZone }: { keys: ApiKeyItem[]; timeZone: string }) {
  const active = keys.filter((key) => !key.revoked_at);
  const revoked = keys.filter((key) => key.revoked_at);

  return (
    <>
      {active.length ? (
        <ul className="api-key-list">
          {active.map((key) => (
            <li className="api-key-list__item" key={key.id}>
              <span className="min-w-0">
                <strong>{key.name}</strong> <code>{key.prefix}_…</code>
                <span className="api-key-list__meta">
                  {key.last_used_at
                    ? `Último uso em ${formatDateTimePtBr(key.last_used_at, timeZone)}`
                    : "Nunca usada"}
                  {` · criada em ${formatDateTimePtBr(key.created_at, timeZone)}`}
                </span>
              </span>
              <form action={revokeApiKey}>
                <input name="keyId" type="hidden" value={key.id} />
                <ConfirmDialog
                  className="button button--danger-outline button--small"
                  confirmLabel="Revogar chave"
                  confirmation="Quem usa esta chave para de conseguir importar na hora. Não há como desfazer: para voltar, crie outra chave."
                  label="Revogar"
                  title={`Revogar a chave ${key.name}`}
                  triggerLabel={`Revogar a chave ${key.name}`}
                />
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted text-sm">Nenhuma chave ativa.</p>
      )}

      {revoked.length ? (
        <details className="api-key-revoked">
          <summary>
            <Icon className="size-4" name="chevron-down" />
            {revoked.length === 1 ? "1 chave revogada" : `${revoked.length} chaves revogadas`}
          </summary>
          <ul className="api-key-list">
            {revoked.map((key) => (
              <li className="api-key-list__item" data-revoked="true" key={key.id}>
                <span className="min-w-0">
                  <strong>{key.name}</strong> <code>{key.prefix}_…</code>
                  <span className="api-key-list__meta">
                    Revogada em {formatDateTimePtBr(key.revoked_at ?? key.created_at, timeZone)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
