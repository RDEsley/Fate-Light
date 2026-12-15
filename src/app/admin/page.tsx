import type { Metadata, Route } from "next";
import Link from "next/link";

import { AccountShell } from "@/app/_components/account-shell";
import { Icon, type IconName } from "@/components/ui/icon";
import { RecordCell, RecordList, RecordRow, type RecordTone } from "@/components/ui/record-row";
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
  type PlatformUserState,
} from "@/features/platform-admin/users";

import { AdminUserActions, CreateUserButton } from "./user-actions";

export const metadata: Metadata = { title: "Administração" };

const stateTone: Record<PlatformUserState, RecordTone> = {
  active: "positive",
  blocked: "danger",
  deletion: "muted",
  onboarding: "warning",
};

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

  const stats: { icon: IconName; label: string; value: number }[] = [
    { icon: "users", label: "Contas", value: counts.total },
    { icon: "check", label: "Ativas", value: counts.active },
    { icon: "shield", label: "Bloqueadas", value: counts.blocked },
    { icon: "history", label: "Cadastro incompleto", value: counts.onboarding },
    { icon: "plus", label: "Novas em 30 dias", value: counts.newLast30Days },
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
            <div className="admin-stat panel-card" key={stat.label}>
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
            <h2 className="font-black" id="admin-users">
              Usuários
            </h2>
            <form action="/admin" className="admin-toolbar__search" method="get" role="search">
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
            <RecordList
              columns="minmax(0, 1.6fr) minmax(0, 1.2fr) minmax(0, 1fr) auto"
              head={["Conta", "Empresa", "Último acesso", "Situação"]}
            >
              {visible.map((user) => (
                <UserRow
                  isSelf={user.user_id === context.userId}
                  key={user.user_id}
                  timeZone={timeZone}
                  user={user}
                />
              ))}
            </RecordList>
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

function UserRow({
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
    <RecordRow
      cells={
        <>
          <RecordCell
            label="Empresa"
            note={user.workspace_name ? `${user.clients_count ?? 0} cliente(s)` : undefined}
            noteTone="muted"
          >
            {user.workspace_name ?? "Sem empresa"}
          </RecordCell>
          <RecordCell label="Último acesso">
            {lastAccess ? formatDateTimePtBr(lastAccess, timeZone) : "Nunca entrou"}
          </RecordCell>
        </>
      }
      status={platformUserStateLabel[state]}
      subtitle={
        <>
          {user.email}
          {user.is_platform_admin ? " · Administrador" : ""}
          {isSelf ? " · Você" : ""}
        </>
      }
      title={name}
      tone={stateTone[state]}
    >
      <dl className="admin-user-facts">
        <div>
          <dt>Telefone</dt>
          <dd>{user.phone || "Não informado"}</dd>
        </div>
        <div>
          <dt>Conta criada</dt>
          <dd>{user.created_at ? formatDateTimePtBr(user.created_at, timeZone) : "—"}</dd>
        </div>
        <div>
          <dt>E-mail confirmado</dt>
          <dd>
            {user.email_confirmed_at
              ? formatDateTimePtBr(user.email_confirmed_at, timeZone)
              : "Ainda não"}
          </dd>
        </div>
        <div>
          <dt>Último login</dt>
          <dd>{user.last_sign_in_at ? formatDateTimePtBr(user.last_sign_in_at, timeZone) : "—"}</dd>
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
    </RecordRow>
  );
}
