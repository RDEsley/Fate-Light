-- Endurece a administração da plataforma (ADR-0041, revisão de 2026-12-15).
--
-- 1. Link de recuperação, senha provisória e troca de e-mail dão a quem pede o acesso à conta.
--    Contra cliente isso é suporte, auditado; contra outro administrador seria tomar o papel
--    dele. O banco recusa essas ações quando o alvo é outro administrador.
-- 2. `grant_platform_admin` era `security definer` no schema exposto. O corpo vai para
--    `private` e o público vira um invólucro `security invoker`, como as outras funções.
--
-- Reversão: recriar private.admin_record_event e public.grant_platform_admin como em
--   20261215142915 e drop function private.grant_platform_admin(text).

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

  -- Senha e e-mail de outro administrador dariam a quem pede o acesso dele: só ele mesmo troca.
  if p_action in ('password_reset_sent', 'password_set', 'email_changed')
    and p_target_user_id <> v_actor
    and private.is_platform_admin(p_target_user_id) then
    raise insufficient_privilege using message = 'cannot change access of another platform admin';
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


create or replace function private.grant_platform_admin(p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  -- Quem chega aqui tem execute: só `service_role` (a chave secreta) recebe o grant.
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

revoke all on function private.grant_platform_admin(text) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.grant_platform_admin(text) to service_role;

create or replace function public.grant_platform_admin(p_email text)
returns text
language sql
security invoker
set search_path = ''
as $$
  select private.grant_platform_admin(p_email);
$$;

revoke all on function public.grant_platform_admin(text) from public, anon, authenticated;
grant execute on function public.grant_platform_admin(text) to service_role;