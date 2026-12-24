import type { Metadata, Route } from "next";
import Link from "next/link";

import { AccountShell } from "@/app/_components/account-shell";
import { Icon, type IconName } from "@/components/ui/icon";
import { SearchClearField } from "@/components/ui/search-clear-field";
import { formatDateTimePtBr } from "@/features/mvp/format";
import { requirePlatformAdmin } from "@/features/platform-admin/guard";
import {
  canDeleteImmediately,
  countPlatformUsers,
  filterPlatformUsers,
  parsePlatformUserFilter,
  platformUserFilters,
  platformUserState,
  platformUserStateLabel,
  type PlatformUser,
} from "@/features/platform-admin/users";

import { AdminUserActions, CreateUserButton } from "./user-actions";

export const metadata: Metadata = { title: "Administração" };

/**
 * Console da plataforma (ADR-0004 e ADR-0041): contas de todas as empresas, sem nenhum dado
 * financeiro. Cada mudança pede motivo e vira evento imutável de auditoria no banco.
 */
export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ busca?: string; estado?: string }>;
}) {
  const [query, context] = await Promise.all([searchParams, requirePlatformAdmin()]);
  const { data, error } = await context.supabase.rpc("admin_list_users");
  const users: PlatformUser[] = data ?? [];
  const filter = parsePlatformUserFilter(query.estado);
  const search = (query.busca ?? "").trim().slice(0, 120);
  const visible = filterPlatformUsers(users, filter, search);
  const counts = countPlatformUsers(users, new Date());
  const timeZone = context.workspaceTimezone;

  const stats: { icon: IconName; label: string; tone: string; value: number }[] = [
    { icon: "users", label: "Contas", tone: "brand", value: counts.total },
    { icon: "check-circle", label: "Ativas", tone: "positive", value: counts.active },
    { icon: "pause", label: "Bloqueadas", tone: "negative", value: counts.blocked },
    { icon: "history", label: "Cadastro incompleto", tone: "warning", value: counts.onboarding },
    { icon: "sparkles", label: "Novas em 30 dias", tone: "sky", value: counts.newLast30Days },
  ];

  const filterHref = (value: string) => {
    const params = new URLSearchParams();
    if (value !== "all") params.set("estado", value);
    if (search) params.set("busca", search);
    const qs = params.toString();
    return (qs ? `/admin?${qs}` : "/admin") as Route;
  };

  return (
    <AccountShell
      description="Contas de todas as empresas. Sem acesso a dados financeiros; toda mudança fica registrada com o motivo."
      title="Administração"
    >
      <div className="grid gap-4">
        <section aria-label="Resumo das contas" className="admin-stats">
          {stats.map((stat) => (
            <div className="admin-stat" data-tone={stat.tone} key={stat.label}>
              <span className="admin-stat__icon">
                <Icon className="size-4" name={stat.icon} />
              </span>
              <span className="admin-stat__label">{stat.label}</span>
              <strong className="admin-stat__value">{stat.value}</strong>
            </div>
          ))}
        </section>

        <section aria-labelledby="admin-users" className="panel-card grid gap-3">
          <div className="admin-toolbar">
            <h2 className="admin-toolbar__title" id="admin-users">
              Usuários <span>{visible.length}</span>
            </h2>
            <form
              action="/admin"
              aria-label="Buscar contas"
              className="admin-toolbar__search"
              method="get"
              role="search"
            >
              {filter !== "all" ? <input name="estado" type="hidden" value={filter} /> : null}
              <Icon className="text-muted size-4 shrink-0" name="search" />
              <SearchClearField
                aria-label="Buscar usuários"
                defaultValue={search}
                name="busca"
                placeholder="Nome, e-mail, telefone ou empresa"
              />
            </form>
            <CreateUserButton />
          </div>

          <div aria-label="Filtrar por situação" className="filter-pills" role="group">
            {platformUserFilters.map((option) => (
              <Link
                aria-current={filter === option.value ? "true" : undefined}
                className="statement-filter-link"
                data-active={filter === option.value ? "true" : undefined}
                href={filterHref(option.value)}
                key={option.value}
              >
                {option.label}
              </Link>
            ))}
          </div>

          {error ? (
            <p className="helper-note" role="status">
              <Icon className="size-4" name="info" />
              Não foi possível carregar as contas agora. Recarregue a página em instantes.
            </p>
          ) : visible.length ? (
            <ul className="admin-users">
              {visible.map((user) => (
                <UserCard
                  isSelf={user.user_id === context.userId}
                  key={user.user_id}
                  timeZone={timeZone}
                  user={user}
                />
              ))}
            </ul>
          ) : (
            <p className="text-muted text-sm">
              {users.length ? "Nenhuma conta com estes filtros." : "Nenhuma conta cadastrada."}
            </p>
          )}
        </section>
      </div>
    </AccountShell>
  );
}

/** Iniciais e uma cor estável por pessoa: a mesma conta tem sempre a mesma carinha. */
const avatarTones = ["brand", "sun", "sky", "rose", "mint"] as const;
function avatarTone(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return avatarTones[hash % avatarTones.length];
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")
  ).toUpperCase();
}

function UserCard({
  isSelf,
  timeZone,
  user,
}: {
  isSelf: boolean;
  timeZone: string;
  user: PlatformUser;
}) {
  const state = platformUserState(user);
  const lastAccess = user.last_seen_at ?? user.last_sign_in_at;
  const name = user.full_name?.trim() || user.email || "Conta sem nome";

  return (
    <li className="admin-user" data-state={state}>
      <div className="admin-user__head">
        <span
          aria-hidden="true"
          className="admin-user__avatar"
          data-tone={avatarTone(user.user_id)}
        >
          {initials(name) || "?"}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="admin-user__name">{name}</h3>
          <p className="admin-user__email">{user.email}</p>
        </div>
        <span className="admin-user__state">{platformUserStateLabel[state]}</span>
      </div>
      {user.is_platform_admin || isSelf ? (
        <p className="admin-user__badges">
          {user.is_platform_admin ? (
            <span>
              <Icon className="size-3" name="shield" /> Administrador
            </span>
          ) : null}
          {isSelf ? <span>Você</span> : null}
        </p>
      ) : null}
      <dl className="admin-user__facts">
        <div>
          <dt>
            <Icon className="size-3.5" name="building" /> Empresa
          </dt>
          <dd>{user.workspace_name ?? "Sem empresa"}</dd>
        </div>
        <div>
          <dt>
            <Icon className="size-3.5" name="users" /> Clientes
          </dt>
          <dd>{user.workspace_name ? (user.clients_count ?? 0) : "—"}</dd>
        </div>
        <div>
          <dt>
            <Icon className="size-3.5" name="history" /> Último acesso
          </dt>
          <dd>{lastAccess ? formatDateTimePtBr(lastAccess, timeZone) : "Nunca entrou"}</dd>
        </div>
        <div>
          <dt>
            <Icon className="size-3.5" name="phone" /> Telefone
          </dt>
          <dd>{user.phone || "Não informado"}</dd>
        </div>
      </dl>
      <AdminUserActions
        user={{
          blocked: state === "blocked",
          canDeleteNow: canDeleteImmediately(user),
          email: user.email ?? "",
          fullName: user.full_name ?? "",
          hasProfile: state !== "onboarding",
          isSelf,
          phone: user.phone ?? "",
          userId: user.user_id,
        }}
      />
    </li>
  );
}
