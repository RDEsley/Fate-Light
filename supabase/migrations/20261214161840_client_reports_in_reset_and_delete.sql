-- Relatórios de clientes (ADR-0038), parte 5: as rotinas que apagam dados passam a conhecer
-- as tabelas novas. Sem isto, "EXCLUIR TUDO" pararia na FK dos relatórios e a exclusão do
-- cliente devolveria erro cru em vez de "só arquivar".
--
-- * reset_current_workspace_operational_data: apaga relatórios, números e configurações antes
--   dos clientes.
-- * reset_current_workspace_operational_data_with_documents: devolve também os PDFs dos
--   relatórios, para a aplicação limpar o Storage.
-- * delete_client_record: cliente com relatório ou números de período só pode ser arquivado;
--   a configuração sozinha sai junto com o cliente.
--
-- Transferir e consolidar clientes não mudam: os relatórios ficam no cliente de origem, que é
-- arquivado e continua consultável (fase seguinte decide se eles acompanham o destino).
--
-- Reversão: reaplicar as três funções como estão em 20261206024306_client_contracts.sql.

-- "EXCLUIR TUDO" (vigente: 20261206024306): apaga também os relatórios.
create or replace function public.reset_current_workspace_operational_data(p_confirmation text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_workspace_id uuid;
  v_counts jsonb;
begin
  -- Comparar com <> deixava passar a confirmação nula.
  if p_confirmation is distinct from 'EXCLUIR TUDO' then
    raise invalid_parameter_value using message = 'invalid confirmation';
  end if;

  select member.workspace_id
  into v_workspace_id
  from public.workspace_members as member
  join public.workspaces as workspace on workspace.id = member.workspace_id
  join public.profiles as profile on profile.id = member.user_id
  where member.user_id = v_user_id
    and member.role = 'owner'
    and member.status = 'active'
    and workspace.status = 'active'
    and profile.account_status = 'active'
  limit 1
  for update of workspace;

  if v_user_id is null or v_workspace_id is null then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  select jsonb_build_object(
    'clients', (select count(*) from public.clients where workspace_id = v_workspace_id),
    'services', (select count(*) from public.client_services where workspace_id = v_workspace_id),
    'charges', (select count(*) from public.charges where workspace_id = v_workspace_id),
    'expenses', (select count(*) from public.expenses where workspace_id = v_workspace_id),
    'domains', (select count(*) from public.domains where workspace_id = v_workspace_id),
    'activities', (select count(*) from public.activity_events where workspace_id = v_workspace_id)
  ) into v_counts;

  delete from public.manual_alerts where workspace_id = v_workspace_id;
  delete from public.charges where workspace_id = v_workspace_id;
  delete from public.expenses where workspace_id = v_workspace_id;
  delete from public.domains where workspace_id = v_workspace_id;
  delete from public.client_services where workspace_id = v_workspace_id;
  delete from public.client_contacts where workspace_id = v_workspace_id;
  delete from public.client_contracts where workspace_id = v_workspace_id;
  -- Documentos saem em cascata com o relatório.
  delete from public.client_reports where workspace_id = v_workspace_id;
  delete from public.client_report_metrics where workspace_id = v_workspace_id;
  delete from public.client_report_settings where workspace_id = v_workspace_id;
  delete from public.client_entities where workspace_id = v_workspace_id;
  delete from public.clients where workspace_id = v_workspace_id;
  delete from public.services where workspace_id = v_workspace_id;
  delete from public.vendors where workspace_id = v_workspace_id;
  delete from public.expense_categories where workspace_id = v_workspace_id;
  delete from public.import_jobs where workspace_id = v_workspace_id;
  delete from public.audit_events where workspace_id = v_workspace_id;
  delete from public.activity_events where workspace_id = v_workspace_id;

  return v_counts;
end;
$$;

-- Limpeza do Storage no "EXCLUIR TUDO" (vigente: 20261206024306): devolve também os PDFs
-- dos relatórios.
create or replace function public.reset_current_workspace_operational_data_with_documents(
  p_confirmation text
)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_workspace_id uuid;
  v_object_paths text[];
begin
  if p_confirmation is distinct from 'EXCLUIR TUDO' then
    raise invalid_parameter_value using message = 'invalid confirmation';
  end if;

  select member.workspace_id
  into v_workspace_id
  from public.workspace_members as member
  join public.workspaces as workspace on workspace.id = member.workspace_id
  join public.profiles as profile on profile.id = member.user_id
  where member.user_id = v_user_id
    and member.role = 'owner'
    and member.status = 'active'
    and workspace.status = 'active'
    and profile.account_status = 'active'
  limit 1
  for update of workspace;

  if v_user_id is null or v_workspace_id is null then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  select coalesce(array_agg(document.object_path order by document.object_path), array[]::text[])
  into v_object_paths
  from public.fiscal_documents as document
  where document.workspace_id = v_workspace_id;

  -- Anexos de contrato vivem no mesmo bucket privado e saem junto.
  select v_object_paths || coalesce(
    array_agg(contract.document_path order by contract.document_path),
    array[]::text[]
  )
  into v_object_paths
  from public.client_contracts as contract
  where contract.workspace_id = v_workspace_id
    and contract.document_path is not null;

  -- PDFs dos relatórios, todas as versões.
  select v_object_paths || coalesce(
    array_agg(report_document.object_path order by report_document.object_path),
    array[]::text[]
  )
  into v_object_paths
  from public.client_report_documents as report_document
  where report_document.workspace_id = v_workspace_id;

  delete from public.fiscal_documents
  where workspace_id = v_workspace_id;

  perform public.reset_current_workspace_operational_data(p_confirmation);
  return v_object_paths;
end;
$$;

-- Exclusão de cliente (vigente: 20261206024306): cliente com relatório só pode ser arquivado.
CREATE OR REPLACE FUNCTION public.delete_client_record(p_client_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_workspace_id uuid;
begin
  select client.workspace_id
  into v_workspace_id
  from public.clients as client
  where client.id = p_client_id
    and (select private.is_active_workspace_owner(client.workspace_id))
  for update;

  if v_workspace_id is null then
    return 'not_found';
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if exists (
    select 1 from public.client_services where workspace_id = v_workspace_id and client_id = p_client_id
    union all
    select 1 from public.charges where workspace_id = v_workspace_id and client_id = p_client_id
    union all
    select 1 from public.expenses where workspace_id = v_workspace_id and client_id = p_client_id
    union all
    select 1 from public.domains where workspace_id = v_workspace_id and client_id = p_client_id
    union all
    select 1 from public.client_entities where workspace_id = v_workspace_id and client_id = p_client_id
    union all
    select 1 from public.client_contracts where workspace_id = v_workspace_id and client_id = p_client_id
    union all
    select 1 from public.client_reports where workspace_id = v_workspace_id and client_id = p_client_id
    union all
    select 1 from public.client_report_metrics where workspace_id = v_workspace_id and client_id = p_client_id
  ) then
    return 'blocked';
  end if;

  delete from public.client_contacts
  where workspace_id = v_workspace_id and client_id = p_client_id;

  delete from public.client_report_settings
  where workspace_id = v_workspace_id and client_id = p_client_id;

  delete from public.clients
  where workspace_id = v_workspace_id and id = p_client_id;

  return 'deleted';
end;
$fn$;
