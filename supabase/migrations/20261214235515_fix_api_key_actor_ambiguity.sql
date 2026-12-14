-- Chaves de API (ADR-0040): conserta a validação da chave.
--
-- As colunas de retorno de `private.api_key_actor` (`key_id`, `workspace_id`) têm o mesmo nome
-- das colunas de `private.api_key_usage` e `public.api_keys`; no `on conflict (key_id, ...)` o
-- PL/pgSQL não sabia qual usar e toda chamada da API falhava com "column reference is
-- ambiguous". `#variable_conflict use_column` faz o nome valer como coluna. Nada mais muda.
--
-- Reversão: recriar a função como em 20261214223226_api_report_functions.sql (volta o erro).

create or replace function private.api_key_actor(p_key_hash text, p_count boolean default true)
returns table (key_id uuid, workspace_id uuid, actor_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
-- As colunas de retorno (`key_id`, `workspace_id`) têm o nome das colunas das tabelas.
#variable_conflict use_column
declare
  v_key public.api_keys%rowtype;
  v_window timestamptz := date_trunc('hour', statement_timestamp());
  v_calls integer;
begin
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'FL401', message = 'invalid api key';
  end if;

  select * into v_key
  from public.api_keys as api_key
  where api_key.key_hash = p_key_hash
    and api_key.revoked_at is null
    and 'reports:write' = any(api_key.scopes);
  if v_key.id is null then
    raise exception using errcode = 'FL401', message = 'invalid api key';
  end if;

  -- Identidade de quem criou a chave, só nesta transação.
  perform set_config('request.jwt.claim.sub', v_key.created_by::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_key.created_by, 'role', 'authenticated')::text,
    true
  );
  if not (select private.is_active_workspace_owner(v_key.workspace_id)) then
    raise exception using errcode = 'FL401', message = 'invalid api key';
  end if;

  if p_count then
    -- O aumento é desfeito junto com o erro, então a contagem para em 60 e segue recusando.
    insert into private.api_key_usage as usage (key_id, window_start, calls)
    values (v_key.id, v_window, 1)
    on conflict (key_id, window_start) do update set calls = usage.calls + 1
    returning usage.calls into v_calls;
    if v_calls > 60 then
      raise exception using errcode = 'FL429', message = 'rate limit exceeded';
    end if;
    delete from private.api_key_usage as usage
    where usage.key_id = v_key.id
      and usage.window_start < v_window - interval '2 days';
    update public.api_keys set last_used_at = statement_timestamp() where id = v_key.id;
  end if;

  return query select v_key.id, v_key.workspace_id, v_key.created_by;
end;
$$;

revoke all on function private.api_key_actor(text, boolean) from public, anon, authenticated;
