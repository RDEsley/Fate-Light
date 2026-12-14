-- Chaves de API por workspace (ADR-0040), usadas pela importação de relatórios (ADR-0038).
--
-- O banco nunca vê a chave: a aplicação guarda só o HMAC-SHA256 dela com um pepper do ambiente
-- (`API_KEY_PEPPER`). Sem o pepper, um vazamento desta tabela não serve para montar chave nem
-- para testar candidatas. `key_hash` não tem grant de leitura para `authenticated`: nem o dono
-- lê o hash pela API; ele aparece só na criação, já como chave, e nunca mais.
--
-- A chave age em nome de quem a criou (`created_by`), que precisa continuar dono ativo do
-- workspace: suspender a conta ou sair do workspace desliga as chaves dela sem passo extra.
-- Revogar é definitivo (gatilho impede voltar `revoked_at` a nulo).
--
-- `private.api_key_usage`: contagem por chave e por hora para o limite de chamadas. Fica no
-- schema privado, sem grant nenhum; só as funções da API (migration seguinte) mexem nela.
--
-- Reversão:
--   drop table private.api_key_usage;
--   drop table public.api_keys;
--   drop function private.protect_api_key_update();

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  prefix text not null,
  key_hash text not null,
  scopes text[] not null default array['reports:write']::text[],
  created_at timestamptz not null default statement_timestamp(),
  -- Sem FK para profiles, como nas demais colunas de autoria: a função da API confere a cada
  -- chamada que `created_by` ainda é dono ativo do workspace.
  created_by uuid not null default auth.uid(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid,
  constraint api_keys_workspace_id_id_unique unique (workspace_id, id),
  constraint api_keys_hash_unique unique (key_hash),
  constraint api_keys_prefix_unique unique (prefix),
  constraint api_keys_name_check check (char_length(btrim(name)) between 2 and 60),
  -- Prefixo visível ("flk_" + 8 caracteres): identifica a chave na lista sem revelá-la.
  constraint api_keys_prefix_check check (prefix ~ '^flk_[a-z0-9]{8}$'),
  constraint api_keys_hash_check check (key_hash ~ '^[0-9a-f]{64}$'),
  constraint api_keys_scopes_check
    check (cardinality(scopes) between 1 and 4 and scopes <@ array['reports:write']::text[]),
  constraint api_keys_revoked_check check ((revoked_at is null) = (revoked_by is null))
);

comment on table public.api_keys is
  'Chaves de API do workspace. Só o HMAC da chave é guardado; a chave aparece uma vez, ao criar.';

create index api_keys_workspace_created_idx on public.api_keys (workspace_id, created_at desc);

-- Depois de criada, só a revogação muda (e uma vez). `last_used_at` é escrito pelas funções da
-- API, que rodam como dono e não passam por este gatilho de permissão de coluna.
create or replace function private.protect_api_key_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise check_violation using message = 'revoked api key cannot be restored';
  end if;
  if new.revoked_at is not null and old.revoked_at is null then
    new.revoked_by := (select auth.uid());
    if new.revoked_by is null then
      raise insufficient_privilege using message = 'revoking requires a user';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.protect_api_key_update() from public, anon, authenticated;

create trigger api_keys_protect_update
before update on public.api_keys
for each row execute function private.protect_api_key_update();

alter table public.api_keys enable row level security;
alter table public.api_keys force row level security;

revoke all on table public.api_keys from public, anon, authenticated;
grant select (
  id, workspace_id, name, prefix, scopes, created_at, created_by, last_used_at, revoked_at,
  revoked_by
) on table public.api_keys to authenticated;
grant insert (workspace_id, name, prefix, key_hash, scopes) on table public.api_keys to authenticated;
grant update (revoked_at) on table public.api_keys to authenticated;

create policy api_keys_select_active_owner
on public.api_keys for select to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));
create policy api_keys_insert_active_owner
on public.api_keys for insert to authenticated
with check (
  (select private.is_active_workspace_owner(workspace_id))
  and created_by = (select auth.uid())
  and revoked_at is null
);
create policy api_keys_update_active_owner
on public.api_keys for update to authenticated
using ((select private.is_active_workspace_owner(workspace_id)))
with check ((select private.is_active_workspace_owner(workspace_id)));

create table private.api_key_usage (
  key_id uuid not null references public.api_keys(id) on delete cascade,
  window_start timestamptz not null,
  calls integer not null default 0,
  primary key (key_id, window_start),
  constraint api_key_usage_calls_check check (calls >= 0)
);

revoke all on table private.api_key_usage from public, anon, authenticated;
