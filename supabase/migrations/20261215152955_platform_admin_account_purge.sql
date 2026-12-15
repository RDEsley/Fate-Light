-- Exclusão definitiva pela administração (ADR-0041, revisão de 2026-12-15). Até aqui conta com
-- empresa só podia ter a exclusão agendada. O dono da plataforma decidiu poder apagar tudo na
-- hora: a empresa, todos os registros dela e a conta. O evento de auditoria da plataforma fica
-- (sem FK para a conta), o resto some.
--
-- A função apaga, em passadas, toda linha de tabela com `workspace_id` nos schemas `public` e
-- `private`: a ordem das FKs `restrict` não precisa ser conhecida aqui, e tabela nova com
-- `workspace_id` entra sozinha. Os gatilhos de atividade gravam eventos durante a exclusão; eles
-- caem na passada seguinte. Os arquivos do Storage não podem ser apagados por SQL: a função
-- devolve a lista e a Server Action remove pela API.
--
-- Reversão: drop function public.admin_purge_account(uuid, text);
--   drop function private.admin_purge_account(uuid, text);

create or replace function private.admin_purge_account(p_user_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := private.require_platform_admin();
  v_reason text := private.admin_reason(p_reason);
  v_workspaces uuid[];
  v_files jsonb;
  v_table record;
  v_deleted bigint;
  v_progress bigint;
  v_remaining bigint;
  v_pass integer := 0;
begin
  if p_user_id = v_actor then
    raise check_violation using message = 'platform admin cannot delete own account';
  end if;

  if not exists (select 1 from auth.users as account where account.id = p_user_id) then
    raise no_data_found using message = 'user not found';
  end if;

  select coalesce(array_agg(workspace.id), '{}')
  into v_workspaces
  from public.workspaces as workspace
  where workspace.created_by = p_user_id;

  select coalesce(jsonb_agg(jsonb_build_object('bucket', object.bucket_id, 'name', object.name)), '[]')
  into v_files
  from storage.objects as object
  where (object.bucket_id = 'workspace-documents'
      and split_part(object.name, '/', 1) = any (select id::text from unnest(v_workspaces) as id))
    or (object.bucket_id = 'profile-avatars' and split_part(object.name, '/', 1) = p_user_id::text);

  insert into private.platform_admin_audit_events (actor_user_id, target_user_id, action, reason)
  values (v_actor, p_user_id, 'user_deleted', v_reason);

  if cardinality(v_workspaces) > 0 then
    loop
      v_pass := v_pass + 1;
      v_progress := 0;
      v_remaining := 0;
      for v_table in
        select columns.table_schema, columns.table_name
        from information_schema.columns as columns
        join information_schema.tables as tables
          on tables.table_schema = columns.table_schema
         and tables.table_name = columns.table_name
         and tables.table_type = 'BASE TABLE'
        where columns.table_schema in ('public', 'private')
          and columns.column_name = 'workspace_id'
          and columns.table_name <> 'workspaces'
      loop
        begin
          execute format('delete from %I.%I where workspace_id = any ($1)',
            v_table.table_schema, v_table.table_name)
          using v_workspaces;
          get diagnostics v_deleted = row_count;
          v_progress := v_progress + v_deleted;
        exception when foreign_key_violation or restrict_violation then
          -- Ainda há filhas apontando para esta tabela: ela sai numa passada seguinte.
          v_remaining := v_remaining + 1;
        end;
      end loop;

      exit when v_remaining = 0 and v_progress = 0;
      if v_pass >= 30 then
        raise exception 'account purge did not converge';
      end if;
    end loop;
  end if;

  delete from public.audit_events where actor_user_id = p_user_id;
  delete from private.identity_bootstrap_audit_events where actor_user_id = p_user_id;
  delete from private.account_lifecycle_requests where user_id = p_user_id;
  delete from public.workspaces where id = any (v_workspaces);

  return jsonb_build_object('files', v_files, 'workspaces', cardinality(v_workspaces));
end;
$fn$;

revoke all on function private.admin_purge_account(uuid, text) from public, anon, authenticated;
grant execute on function private.admin_purge_account(uuid, text) to authenticated;

create or replace function public.admin_purge_account(p_user_id uuid, p_reason text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.admin_purge_account(p_user_id, p_reason);
$$;

revoke all on function public.admin_purge_account(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_purge_account(uuid, text) to authenticated;
