-- Funções da API de relatórios (ADR-0038 fase 2, ADR-0040).
--
-- As rotas /api/reports/* não têm sessão de usuário. Elas chamam só estas funções, com a chave
-- secreta do servidor, e cada função começa autenticando a chave pelo hash: o workspace nunca
-- vem da requisição, vem da chave. Execute é exclusivo de `service_role`; `anon` e
-- `authenticated` não chamam nada daqui.
--
-- `private.api_key_actor` valida a chave (existe, não revogada, tem o escopo), confere que quem
-- a criou continua dono ativo do workspace, aplica o limite por hora e assume a identidade dele
-- na transação (`request.jwt.claims`), para `auth.uid()`, `created_by`, gatilhos de auditoria e
-- `is_active_workspace_owner` funcionarem como numa chamada da tela. A importação reaproveita
-- `public.import_client_report`, então as regras (tudo ou nada, relatório enviado não muda) são
-- as mesmas da tela.
--
-- Erros têm SQLSTATE próprio, que a rota traduz sem repassar detalhe do banco:
--   FL401 chave inválida, revogada ou sem dono ativo; FL429 limite de chamadas;
--   FL404 cliente ou relatório fora do workspace da chave; FL409 ciclo fora do dia de ciclo do
--   cliente; FL422 dado recusado.
--
-- Reversão:
--   drop function public.api_attach_report_document(text, uuid, text, bigint, text);
--   drop function public.api_report_document_target(text, uuid);
--   drop function public.api_import_client_report(text, jsonb);
--   drop function public.api_list_report_clients(text);
--   drop function private.api_key_actor(text, boolean);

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

create or replace function public.api_list_report_clients(p_key_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
begin
  select actor.workspace_id into v_workspace_id from private.api_key_actor(p_key_hash) as actor;
  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'report_key', settings.report_key,
          'name', client.name,
          'template', settings.template,
          'cycle_start_day', settings.cycle_start_day,
          'management_started_on', settings.management_started_on,
          'active', client.commercial_status = 'active'
        )
        order by settings.report_key
      )
      from public.client_report_settings as settings
      join public.clients as client
        on client.workspace_id = settings.workspace_id and client.id = settings.client_id
      where settings.workspace_id = v_workspace_id
        and client.archived_at is null
    ),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.api_import_client_report(p_key_hash text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
  v_client_id uuid;
  v_result jsonb;
  v_constraint text;
begin
  select actor.workspace_id into v_workspace_id from private.api_key_actor(p_key_hash) as actor;

  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception using errcode = 'FL422', message = 'invalid report payload';
  end if;

  -- O cliente sai do código dentro do workspace da chave: outro workspace nunca é alcançado,
  -- mesmo com um `client_id` no corpo (ele é sobrescrito abaixo).
  select settings.client_id into v_client_id
  from public.client_report_settings as settings
  where settings.workspace_id = v_workspace_id
    and settings.report_key = p_payload ->> 'client_key';
  if v_client_id is null then
    raise exception using errcode = 'FL404', message = 'unknown client_key';
  end if;

  begin
    v_result := public.import_client_report(
      p_payload || jsonb_build_object('client_id', v_client_id)
    );
  exception
    when check_violation or invalid_parameter_value or not_null_violation
      or invalid_text_representation or datetime_field_overflow or numeric_value_out_of_range then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'report_cycle_alignment' then
        raise exception using errcode = 'FL409', message = 'cycle does not match client cycle day';
      end if;
      raise exception using errcode = 'FL422', message = 'report rejected by validation';
  end;

  return v_result || jsonb_build_object('client_id', v_client_id);
end;
$$;

create or replace function public.api_report_document_target(p_key_hash text, p_report_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
  v_client_id uuid;
  v_next integer;
begin
  select actor.workspace_id into v_workspace_id from private.api_key_actor(p_key_hash) as actor;
  select report.client_id into v_client_id
  from public.client_reports as report
  where report.workspace_id = v_workspace_id and report.id = p_report_id;
  if v_client_id is null then
    raise exception using errcode = 'FL404', message = 'report not found';
  end if;
  select coalesce(max(document.version), 0) + 1 into v_next
  from public.client_report_documents as document
  where document.workspace_id = v_workspace_id and document.report_id = p_report_id;
  return jsonb_build_object(
    'client_id', v_client_id,
    'next_version', v_next,
    'workspace_id', v_workspace_id
  );
end;
$$;

-- Segunda chamada do envio do PDF, depois do upload: não conta no limite (é a mesma operação).
create or replace function public.api_attach_report_document(
  p_key_hash text,
  p_report_id uuid,
  p_object_path text,
  p_size_bytes bigint,
  p_checksum text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
  v_version integer;
  v_document_id uuid;
begin
  select actor.workspace_id into v_workspace_id
  from private.api_key_actor(p_key_hash, false) as actor;

  perform 1
  from public.client_reports as report
  where report.workspace_id = v_workspace_id and report.id = p_report_id
  for update;
  if not found then
    raise exception using errcode = 'FL404', message = 'report not found';
  end if;
  if p_object_path is null
    or p_object_path not like v_workspace_id::text || '/reports/' || p_report_id::text || '/%' then
    raise exception using errcode = 'FL422', message = 'invalid document path';
  end if;

  select coalesce(max(document.version), 0) + 1 into v_version
  from public.client_report_documents as document
  where document.workspace_id = v_workspace_id and document.report_id = p_report_id;

  begin
    insert into public.client_report_documents (
      workspace_id, report_id, version, object_path, size_bytes, checksum_sha256
    ) values (
      v_workspace_id, p_report_id, v_version, p_object_path, p_size_bytes, p_checksum
    )
    returning id into v_document_id;
  exception
    when check_violation or unique_violation then
      raise exception using errcode = 'FL422', message = 'document rejected by validation';
  end;

  return jsonb_build_object('document_id', v_document_id, 'version', v_version);
end;
$$;

revoke all on function public.api_list_report_clients(text) from public, anon, authenticated;
revoke all on function public.api_import_client_report(text, jsonb)
  from public, anon, authenticated;
revoke all on function public.api_report_document_target(text, uuid)
  from public, anon, authenticated;
revoke all on function public.api_attach_report_document(text, uuid, text, bigint, text)
  from public, anon, authenticated;

grant execute on function public.api_list_report_clients(text) to service_role;
grant execute on function public.api_import_client_report(text, jsonb) to service_role;
grant execute on function public.api_report_document_target(text, uuid) to service_role;
grant execute on function public.api_attach_report_document(text, uuid, text, bigint, text)
  to service_role;
