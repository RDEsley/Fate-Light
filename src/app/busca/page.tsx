import type { Metadata } from "next";
import Link from "next/link";

import { AccountShell } from "@/app/_components/account-shell";
import { SearchTruncatedNote } from "@/app/_components/search-truncated-note";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon, type IconName } from "@/components/ui/icon";
import { SearchClearField } from "@/components/ui/search-clear-field";
import { preloadAttentionItems } from "@/features/alerts/attention";
import { isoDateInTimeZone } from "@/features/mvp/format";
import { globalSearch, type SearchGroup } from "@/features/search/global-search";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

export const metadata: Metadata = { title: "Busca" };

const groupLabels: Record<SearchGroup["key"], { icon: IconName; title: string }> = {
  charges: { icon: "receipt", title: "Cobranças" },
  clients: { icon: "users", title: "Clientes" },
  domains: { icon: "globe", title: "Domínios" },
  expenses: { icon: "wallet", title: "Despesas" },
  products: { icon: "trend-up", title: "Produtos próprios" },
  services: { icon: "briefcase", title: "Serviços" },
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const [{ q }, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  preloadAttentionItems(context);
  const query = (typeof q === "string" ? q : "").trim().slice(0, 80);
  const result = query
    ? await globalSearch(context, query, isoDateInTimeZone(context.workspaceTimezone))
    : null;
  const shown = result?.groups.filter((group) => group.failed || group.total > 0) ?? [];

  return (
    <AccountShell
      description="Clientes, cobranças, despesas, domínios, serviços e produtos num lugar só."
      title="Busca"
    >
      <form className="panel-card search-form" method="get" role="search">
        <label className="relative">
          <span className="sr-only">Termo da busca</span>
          <Icon
            className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            name="search"
          />
          <SearchClearField
            aria-label="Termo da busca"
            className="min-h-11 w-full rounded-xl pr-4 pl-9 text-sm"
            defaultValue={query}
            placeholder="Nome, descrição, domínio..."
          />
        </label>
        <button className="button button--primary" type="submit">
          Buscar
        </button>
      </form>

      {result && (result.failed || result.truncated) ? (
        <SearchTruncatedNote failed={result.failed} query={query} />
      ) : null}

      {shown.length ? (
        <div className="search-groups">
          {shown.map((group) => (
            <SearchGroupCard group={group} key={group.key} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon="search"
          title={query ? `Nada encontrado para “${query}”` : "O que você procura?"}
        >
          {query
            ? "Confira a grafia ou tente só uma parte do nome."
            : "Digite o nome de um cliente, a descrição de um lançamento ou um domínio."}
        </EmptyState>
      )}
    </AccountShell>
  );
}

function SearchGroupCard({ group }: { group: SearchGroup }) {
  const { icon, title } = groupLabels[group.key];
  return (
    <section aria-labelledby={`busca-${group.key}`} className="search-group">
      <div className="search-group__head">
        <h2 id={`busca-${group.key}`}>
          <Icon className="text-muted size-4" name={icon} /> {title}
          {group.failed ? null : <span className="text-muted font-bold">{group.total}</span>}
        </h2>
        {group.allHref && group.total > group.hits.length ? (
          <Link aria-label={`Ver todos em ${title}`} href={group.allHref}>
            Ver todos
          </Link>
        ) : null}
      </div>
      {group.failed ? (
        <p className="text-muted p-4 text-sm" role="alert">
          Não foi possível buscar aqui agora. Tente de novo.
        </p>
      ) : (
        <ul>
          {group.hits.map((hit) => (
            <li key={hit.id}>
              <Link className="search-hit" href={hit.href}>
                <span className="search-hit__text">
                  <strong>{hit.title}</strong>
                  <small>{hit.detail}</small>
                </span>
                {hit.amount ? (
                  <span className="search-hit__amount" data-financial-value="">
                    {hit.amount}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
