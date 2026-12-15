-- Administração da plataforma (ADR-0004, detalhada na ADR-0041).
--
-- Quem administra fica em `private.platform_admins`, fora de qualquer schema exposto e sem
-- grant: só as funções abaixo leem a tabela, e a concessão inicial é feita pela chave secreta
-- (`grant_platform_admin`), nunca por e-mail no código nem por metadata do usuário.
--
-- O painel vê só dados de conta (nome, e-mail, estado, cadastro, último acesso) e uso agregado
-- não financeiro (quantos clientes). Nenhuma policy financeira passa a considerar o
-- administrador, e nada aqui lê cobranças, despesas ou arquivos.
--
-- Toda ação grava um evento imutável em `private.platform_admin_audit_events` com ator, alvo,
-- ação, motivo e instante. As ações do Auth (senha, e-mail, criar e excluir conta) acontecem na
-- aplicação com a chave secreta, depois de `admin_record_event` registrar o evento: a função
-- confere de novo que quem pede é administrador, e sem evento a ação não roda.
--
-- Reversão:
--   drop function public.grant_platform_admin(text);
--   drop function public.admin_record_event(uuid, text, text);
--   drop function public.admin_schedule_account_deletion(uuid, text);
--   drop function public.admin_update_profile(uuid, text, text, text);
--   drop function public.admin_set_account_status(uuid, text, text);
--   drop function public.admin_list_users();
--   drop function public.is_platform_admin();
--   drop function private.admin_record_event(uuid, text, text);
--   drop function private.admin_schedule_account_deletion(uuid, text);
--   drop function private.admin_update_profile(uuid, text, text, text);
--   drop function private.admin_set_account_status(uuid, text, text);
--   drop function private.admin_list_users();
--   drop function private.require_platform_admin();
--   drop function private.is_platform_admin(uuid);
--   drop table private.platform_admin_audit_events;
--   drop function private.protect_platform_admin_audit_event();
--   drop table private.platform_admins;

create table private.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  granted_at timestamptz not null default statement_timestamp()
);

comment on table private.platform_admins is
  'Administradores da plataforma (ADR-0004). Sem grant: só funções security definer leem.';

revoke all privileges on table private.platform_admins from public, anon, authenticated;

-- Sem FK para auth.users: o evento sobrevive à exclusão do alvo (e do ator) que ele registra.
create table private.platform_admin_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null,
  target_user_id uuid,
  action text not null,
  reason text,
  changed_fields text[] not null default array[]::text[],
  occurred_at timestamptz not null default statement_timestamp(),
  constraint platform_admin_audit_events_action_check check (action in (
    'account_suspended',
    'account_reactivated',
    'profile_updated',
    'deletion_scheduled',
    'password_reset_sent',
    'password_set',
    'email_changed',
    'user_created',
    'user_deleted'
  )),
  constraint platform_admin_audit_events_reason_check
    check (reason is null or char_length(btrim(reason)) between 3 and 500)
);

comment on table private.platform_admin_audit_events is
  'Trilha imutável das ações de administração da plataforma: ator, alvo, ação, motivo e instante.';

create index platform_admin_audit_events_target_idx
  on private.platform_admin_audit_events (target_user_id, occurred_at desc);

revoke all privileges on table private.platform_admin_audit_events
  from public, anon, authenticated;

create or replace function private.protect_platform_admin_audit_event()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise insufficient_privilege using message = 'platform admin audit events are immutable';
end;
$$;

revoke all on function private.protect_platform_admin_audit_event()
  from public, anon, authenticated, service_role;

create trigger platform_admin_audit_events_immutable
before update or delete on private.platform_admin_audit_events
for each row execute function private.protect_platform_admin_audit_event();

create or replace function private.is_platform_admin(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null and exists (
    select 1
    from private.platform_admins as admin
    join public.profiles as profile on profile.id = admin.user_id
    where admin.user_id = p_user_id
      and profile.account_status = 'active'
  );
$$;

revoke all on function private.is_platform_admin(uuid) from public, anon, authenticated;
grant execute on function private.is_platform_admin(uuid) to authenticated;

-- Para quem pede, nunca para outro usuário: a pergunta "fulano é admin?" não fica exposta.
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select private.is_platform_admin((select auth.uid()));
$$;

revoke all on function public.is_platform_admin() from public, anon, authenticated;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function private.require_platform_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if not private.is_platform_admin(v_actor) then
    raise insufficient_privilege using message = 'platform admin required';
  end if;
  return v_actor;
end;
$$;

revoke all on function private.require_platform_admin() from public, anon, authenticated;
grant execute on function private.require_platform_admin() to authenticated;

create or replace function private.admin_reason(p_reason text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_reason is null or char_length(v_reason) not between 3 and 500 then
    raise check_violation using message = 'reason must have 3 to 500 characters';
  end if;
  return v_reason;
end;
$$;

revoke all on function private.admin_reason(text) from public, anon;
grant execute on function private.admin_reason(text) to authenticated;

-- Lista de contas. Só metadados permitidos pela ADR-0004 e a contagem de clientes como uso
-- agregado; nada de valores.
create or replace function private.admin_list_users()
returns table (
  user_id uuid,
  email text,
  full_name text,
  phone text,
  account_status text,
  created_at timestamptz,
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  last_seen_at timestamptz,
  banned_until timestamptz,
  workspace_name text,
  workspace_status text,
  clients_count bigint,
  is_platform_admin boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();

  return query
  select
    account.id,
    account.email::text,
    profile.full_name,
    profile.phone,
    coalesce(profile.account_status, 'onboarding'),
    account.created_at,
    account.email_confirmed_at,
    account.last_sign_in_at,
    profile.last_seen_at,
    account.banned_until,
    workspace.name,
    workspace.status,
    (
      select count(*)
      from public.clients as client
      where client.workspace_id = workspace.id
    ),
    exists (select 1 from private.platform_admins as admin where admin.user_id = account.id)
  from auth.users as account
  left join public.profiles as profile on profile.id = account.id
  left join public.workspaces as workspace on workspace.created_by = account.id
  order by account.created_at desc;
end;
$$;

revoke all on function private.admin_list_users() from public, anon, authenticated;
grant execute on function private.admin_list_users() to authenticated;

create or replace function public.admin_list_users()
returns table (
  user_id uuid,
  email text,
  full_name text,
  phone text,
  account_status text,
  created_at timestamptz,
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  last_seen_at timestamptz,
  banned_until timestamptz,
  workspace_name text,
  workspace_status text,
  clients_count bigint,
  is_platform_admin boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.admin_list_users();
$$;

revoke all on function public.admin_list_users() from public, anon, authenticated;
grant execute on function public.admin_list_users() to authenticated;

-- Bloquear e liberar. Ninguém bloqueia a si mesmo: o painel não pode trancar quem o usa.
create or replace function private.admin_set_account_status(
  p_user_id uuid,
  p_status text,
  p_reason text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_platform_admin();
  v_reason text := private.admin_reason(p_reason);
  v_previous text;
begin
  if p_status is null or p_status not in ('active', 'suspended') then
    raise check_violation using message = 'status must be active or suspended';
  end if;

  if p_user_id = v_actor then
    raise check_violation using message = 'platform admin cannot change own status';
  end if;

  select profile.account_status
  into v_previous
  from public.profiles as profile
  where profile.id = p_user_id
  for update;

  if v_previous is null then
    return 'not_found';
  end if;

  if v_previous = p_status then
    return 'unchanged';
  end if;

  update public.profiles
  set account_status = p_status
  where id = p_user_id;

  insert into private.platform_admin_audit_events (
    actor_user_id, target_user_id, action, reason, changed_fields
  ) values (
    v_actor,
    p_user_id,
    case when p_status = 'active' then 'account_reactivated' else 'account_suspended' end,
    v_reason,
    array['account_status']
  );

  return 'updated';
end;
$$;

revoke all on function private.admin_set_account_status(uuid, text, text)
  from public, anon, authenticated;
grant execute on function private.admin_set_account_status(uuid, text, text) to authenticated;

create or replace function public.admin_set_account_status(
  p_user_id uuid,
  p_status text,
  p_reason text
)
returns text
language sql
security invoker
set search_path = ''
as $$
  select private.admin_set_account_status(p_user_id, p_status, p_reason);
$$;

revoke all on function public.admin_set_account_status(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_set_account_status(uuid, text, text) to authenticated;

-- Nome e telefone da conta. O e-mail é do Auth e muda pela aplicação, com evento próprio.
create or replace function private.admin_update_profile(
  p_user_id uuid,
  p_full_name text,
  p_phone text,
  p_reason text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_platform_admin();
  v_reason text := private.admin_reason(p_reason);
  v_profile public.profiles%rowtype;
  v_name text := btrim(coalesce(p_full_name, ''));
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_changed text[] := array[]::text[];
begin
  select * into v_profile from public.profiles where id = p_user_id for update;
  if v_profile.id is null then
    return 'not_found';
  end if;

  if v_name is distinct from v_profile.full_name then
    v_changed := array_append(v_changed, 'full_name');
  end if;
  if v_phone is distinct from v_profile.phone then
    v_changed := array_append(v_changed, 'phone');
  end if;
  if cardinality(v_changed) = 0 then
    return 'unchanged';
  end if;

  -- As constraints da tabela validam tamanho do nome e do telefone.
  update public.profiles
  set full_name = v_name, phone = v_phone
  where id = p_user_id;

  insert into private.platform_admin_audit_events (
    actor_user_id, target_user_id, action, reason, changed_fields
  ) values (v_actor, p_user_id, 'profile_updated', v_reason, v_changed);

  return 'updated';
end;
$$;

revoke all on function private.admin_update_profile(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function private.admin_update_profile(uuid, text, text, text) to authenticated;

create or replace function public.admin_update_profile(
  p_user_id uuid,
  p_full_name text,
  p_phone text,
  p_reason text
)
returns text
language sql
security invoker
set search_path = ''
as $$
  select private.admin_update_profile(p_user_id, p_full_name, p_phone, p_reason);
$$;

revoke all on function public.admin_update_profile(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_update_profile(uuid, text, text, text) to authenticated;

-- Conta com empresa não é apagada na hora: os registros financeiros têm retenção e histórico
-- (ADR-0010, ADR-0019). A conta para de entrar e o pedido de exclusão fica registrado, no mesmo
-- fluxo do pedido feito pelo próprio usuário.
create or replace function private.admin_schedule_account_deletion(p_user_id uuid, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_platform_admin();
  v_reason text := private.admin_reason(p_reason);
  v_status text;
  v_workspace_id uuid;
begin
  if p_user_id = v_actor then
    raise check_violation using message = 'platform admin cannot delete own account';
  end if;

  select profile.account_status into v_status
  from public.profiles as profile
  where profile.id = p_user_id
  for update;

  if v_status is null then
    return 'not_found';
  end if;

  select workspace.id into v_workspace_id
  from public.workspaces as workspace
  where workspace.created_by = p_user_id;

  update public.profiles set account_status = 'deletion_pending' where id = p_user_id;

  insert into private.account_lifecycle_requests (user_id, workspace_id, request_type)
  select p_user_id, v_workspace_id, 'deletion'
  where not exists (
    select 1
    from private.account_lifecycle_requests as request
    where request.user_id = p_user_id
      and request.request_type = 'deletion'
      and request.status in ('requested', 'verified', 'scheduled', 'processing')
  );

  insert into private.platform_admin_audit_events (
    actor_user_id, target_user_id, action, reason, changed_fields
  ) values (v_actor, p_user_id, 'deletion_scheduled', v_reason, array['account_status']);

  return 'scheduled';
end;
$$;

revoke all on function private.admin_schedule_account_deletion(uuid, text)
  from public, anon, authenticated;
grant execute on function private.admin_schedule_account_deletion(uuid, text) to authenticated;

create or replace function public.admin_schedule_account_deletion(p_user_id uuid, p_reason text)
returns text
language sql
security invoker
set search_path = ''
as $$
  select private.admin_schedule_account_deletion(p_user_id, p_reason);
$$;

revoke all on function public.admin_schedule_account_deletion(uuid, text)
  from public, anon, authenticated;
grant execute on function public.admin_schedule_account_deletion(uuid, text) to authenticated;

-- Evento das ações feitas no Auth pela aplicação. Exige administrador e motivo; o alvo não pode
-- ser quem pede quando a ação tira o acesso dele.
create or replace function private.admin_record_event(
  p_target_user_id uuid,
  p_action text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_platform_admin();
  v_reason text := private.admin_reason(p_reason);
  v_id uuid;
begin
  if p_action is null or p_action not in (
    'password_reset_sent', 'password_set', 'email_changed', 'user_created', 'user_deleted'
  ) then
    raise check_violation using message = 'unsupported platform admin action';
  end if;

  if p_action = 'user_deleted' and p_target_user_id = v_actor then
    raise check_violation using message = 'platform admin cannot delete own account';
  end if;

  if p_action <> 'user_created' and not exists (
    select 1 from auth.users as account where account.id = p_target_user_id
  ) then
    raise no_data_found using message = 'user not found';
  end if;

  insert into private.platform_admin_audit_events (actor_user_id, target_user_id, action, reason)
  values (v_actor, p_target_user_id, p_action, v_reason)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function private.admin_record_event(uuid, text, text)
  from public, anon, authenticated;
grant execute on function private.admin_record_event(uuid, text, text) to authenticated;

create or replace function public.admin_record_event(
  p_target_user_id uuid,
  p_action text,
  p_reason text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.admin_record_event(p_target_user_id, p_action, p_reason);
$$;

revoke all on function public.admin_record_event(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_record_event(uuid, text, text) to authenticated;

-- Concessão pela chave secreta (script de operação), para o primeiro administrador e os
-- seguintes. Devolve se a conta existe, sem dizer mais nada sobre ela.
create or replace function public.grant_platform_admin(p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  select account.id into v_user_id
  from auth.users as account
  where lower(account.email) = lower(btrim(coalesce(p_email, '')));

  if v_user_id is null then
    return 'not_found';
  end if;

  insert into private.platform_admins (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  return 'granted';
end;
$$;

revoke all on function public.grant_platform_admin(text) from public, anon, authenticated;
grant execute on function public.grant_platform_admin(text) to service_role;
