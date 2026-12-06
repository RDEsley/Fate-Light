-- Contratos do cliente (item 6 do QA): vigência, prazo mínimo e multa em texto livre,
-- renovação automática, observações e um anexo privado. O fim do contrato gera um lembrete
-- em Alertas; o vínculo fica em reminder_alert_id para que editar a data mova o lembrete
-- em vez de criar outro.

-- Chave composta para o vínculo com o lembrete: impede apontar para lembrete de outro
-- workspace. `id` já é chave primária, então a unicidade é só formal.
alter table public.manual_alerts
  add constraint manual_alerts_workspace_id_id_unique unique (workspace_id, id);

create table public.client_contracts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  client_id uuid not null,
  title text not null default 'Contrato',
  starts_on date not null,
  ends_on date,
  minimum_term text,
  termination_fee text,
  auto_renews boolean not null default false,
  notes text,
  reminder_alert_id uuid,
  document_path text,
  document_mime text,
  document_size bigint,
  archived_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  created_by uuid not null default auth.uid(),
  updated_by uuid not null default auth.uid(),
  constraint client_contracts_workspace_id_id_unique unique (workspace_id, id),
  constraint client_contracts_client_fk
    foreign key (workspace_id, client_id)
    references public.clients (workspace_id, id)
    on delete restrict,
  constraint client_contracts_reminder_fk
    foreign key (workspace_id, reminder_alert_id)
    references public.manual_alerts (workspace_id, id)
    on delete set null (reminder_alert_id),
  constraint client_contracts_title_check check (char_length(btrim(title)) between 2 and 120),
  constraint client_contracts_period_check check (ends_on is null or ends_on >= starts_on),
  constraint client_contracts_minimum_term_check
    check (minimum_term is null or char_length(btrim(minimum_term)) between 1 and 200),
  constraint client_contracts_termination_fee_check
    check (termination_fee is null or char_length(btrim(termination_fee)) between 1 and 200),
  constraint client_contracts_notes_check check (notes is null or char_length(notes) <= 2000),
  -- Anexo completo ou nenhum, sempre na pasta do próprio workspace.
  constraint client_contracts_document_check check (
    (document_path is null and document_mime is null and document_size is null)
    or (
      document_path like workspace_id::text || '/contracts/%'
      and document_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
      and document_size between 1 and 4194304
    )
  )
);

create index client_contracts_workspace_client_idx
  on public.client_contracts (workspace_id, client_id);
create index client_contracts_reminder_idx
  on public.client_contracts (workspace_id, reminder_alert_id)
  where reminder_alert_id is not null;

comment on table public.client_contracts is
  'Contratos do cliente: vigência, prazo mínimo, multa, renovação e anexo privado.';

create trigger client_contracts_set_updated_at
before update on public.client_contracts
for each row execute function private.set_updated_at();
create trigger client_contracts_set_updated_by
before update on public.client_contracts
for each row execute function private.set_operational_updated_by();
create trigger client_contracts_audit_change
after insert or update on public.client_contracts
for each row execute function private.audit_operational_change();

alter table public.client_contracts enable row level security;
alter table public.client_contracts force row level security;

revoke all on table public.client_contracts from public, anon, authenticated;
grant select on table public.client_contracts to authenticated;
grant insert (
  workspace_id, client_id, title, starts_on, ends_on, minimum_term, termination_fee,
  auto_renews, notes, reminder_alert_id, document_path, document_mime, document_size
) on table public.client_contracts to authenticated;
grant update (
  title, starts_on, ends_on, minimum_term, termination_fee, auto_renews, notes,
  reminder_alert_id, document_path, document_mime, document_size, archived_at
) on table public.client_contracts to authenticated;

create policy client_contracts_select_active_owner
on public.client_contracts for select to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));
create policy client_contracts_insert_active_owner
on public.client_contracts for insert to authenticated
with check (
  (select private.is_active_workspace_owner(workspace_id))
  and created_by = (select auth.uid())
  and updated_by = (select auth.uid())
);
create policy client_contracts_update_active_owner
on public.client_contracts for update to authenticated
using ((select private.is_active_workspace_owner(workspace_id)))
with check (
  (select private.is_active_workspace_owner(workspace_id))
  and updated_by = (select auth.uid())
);

-- As rotinas abaixo são as vigentes, com o contrato incluído; nada mais muda nelas.

-- Auditoria: vigente em 20260909170251, com a nova origem.
alter table public.audit_events
  drop constraint audit_events_entity_type_check,
  drop constraint audit_events_action_check;
alter table public.audit_events
  add constraint audit_events_entity_type_check check (
    entity_type in (
      'client','client_contact','client_contract','client_entity','service','vendor',
      'expense_category'
    )
  ),
  add constraint audit_events_action_check check (
    action ~ '^(client|client_contact|client_contract|client_entity|service|vendor|expense_category)\.(created|updated|archived|restored)$'
  );

create or replace function private.audit_operational_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_user_id uuid := (select auth.uid());
  v_workspace_id uuid := new.workspace_id;
  v_entity_type text;
  v_action text;
  v_changed_fields text[];
  v_new_row jsonb := to_jsonb(new);
  v_old_row jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
begin
  if v_actor_user_id is null
    or not (select private.is_active_workspace_owner(v_workspace_id)) then
    raise exception using errcode = '42501',
      message = 'An active workspace owner is required to change operational records.';
  end if;

  v_entity_type := case tg_table_name
    when 'clients' then 'client'
    when 'client_contacts' then 'client_contact'
    when 'client_contracts' then 'client_contract'
    when 'client_entities' then 'client_entity'
    when 'services' then 'service'
    when 'vendors' then 'vendor'
    when 'expense_categories' then 'expense_category'
    else null
  end;
  if v_entity_type is null then
    raise exception using errcode = '22023', message = 'Unsupported operational audit source.';
  end if;

  if tg_op = 'INSERT' then
    v_action := v_entity_type || '.created';
    select coalesce(array_agg(field.key order by field.key), '{}'::text[])
      into v_changed_fields
    from jsonb_each(v_new_row) as field
    where field.key not in ('id','workspace_id','created_at','updated_at','created_by','updated_by')
      and field.value <> 'null'::jsonb;
  else
    select coalesce(array_agg(new_field.key order by new_field.key), '{}'::text[])
      into v_changed_fields
    from jsonb_each(v_new_row) as new_field
    join jsonb_each(v_old_row) as old_field using (key)
    where new_field.key not in ('updated_at','updated_by')
      and new_field.value is distinct from old_field.value;
    if cardinality(v_changed_fields) = 0 then return new; end if;
    v_action := case
      when old.archived_at is null and new.archived_at is not null then v_entity_type || '.archived'
      when old.archived_at is not null and new.archived_at is null then v_entity_type || '.restored'
      else v_entity_type || '.updated'
    end;
  end if;

  insert into public.audit_events
    (workspace_id, actor_user_id, action, entity_type, entity_id, changed_fields)
  values
    (v_workspace_id, v_actor_user_id, v_action, v_entity_type, new.id, v_changed_fields);
  return new;
end;
$$;

-- "EXCLUIR TUDO" (vigente: 20261201191704): apaga também os contratos.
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

-- Limpeza do Storage no "EXCLUIR TUDO" (vigente: 20260819173029): devolve também os anexos
-- de contrato.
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

  delete from public.fiscal_documents
  where workspace_id = v_workspace_id;

  perform public.reset_current_workspace_operational_data(p_confirmation);
  return v_object_paths;
end;
$$;

-- Exclusão de cliente (vigente: 20261203011904): cliente com contrato só pode ser arquivado.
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
  ) then
    return 'blocked';
  end if;

  delete from public.client_contacts
  where workspace_id = v_workspace_id and client_id = p_client_id;

  delete from public.clients
  where workspace_id = v_workspace_id and id = p_client_id;

  return 'deleted';
end;
$fn$;

-- Transferência de dados (vigente: 20261201191704): os contratos vão para o destino.
create or replace function public.transfer_client_data(
  p_source_client_id uuid,
  p_target_client_id uuid,
  p_confirmation text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_preview jsonb;
  v_workspace_id uuid;
  v_user_id uuid := (select auth.uid());
  v_source public.clients%rowtype;
  v_before_own numeric(15,2);
  v_before_media numeric(15,2);
  v_before_expenses numeric(15,2);
  v_before_charges bigint;
  v_after_own numeric(15,2);
  v_after_media numeric(15,2);
  v_after_expenses numeric(15,2);
  v_after_charges bigint;
  v_entities bigint;
  v_services bigint;
  v_expenses bigint;
  v_domains bigint;
  v_contacts bigint;
  v_service_links jsonb := '[]'::jsonb;
  v_service_entity_links jsonb := '[]'::jsonb;
  v_charge_entity_links jsonb := '[]'::jsonb;
  v_expense_entity_links jsonb := '[]'::jsonb;
  v_domain_entity_links jsonb := '[]'::jsonb;
  v_moved_charge_ids uuid[] := array[]::uuid[];
  v_moved_expense_ids uuid[] := array[]::uuid[];
  v_entity record;
  v_new_name text;
  v_suffix text;
  v_source_archived boolean := false;
  v_renamed_count bigint := 0;
begin
  if coalesce(p_confirmation, '') is distinct from 'TRANSFERIR' then
    return jsonb_build_object('ok', false, 'reason', 'confirmation_required');
  end if;

  v_preview := public.preview_transfer_client_data(p_source_client_id, p_target_client_id);
  if coalesce((v_preview ->> 'ok')::boolean, false) is not true then
    return v_preview;
  end if;

  v_workspace_id := (v_preview ->> 'workspace_id')::uuid;
  v_before_own := (v_preview #>> '{totals,own_received}')::numeric;
  v_before_media := (v_preview #>> '{totals,media}')::numeric;
  v_before_expenses := (v_preview #>> '{totals,expenses_paid}')::numeric;
  v_before_charges := (v_preview #>> '{counts,charges}')::bigint;
  v_entities := (v_preview #>> '{counts,entities}')::bigint;
  v_services := (v_preview #>> '{counts,services}')::bigint;
  v_expenses := (v_preview #>> '{counts,expenses}')::bigint;
  v_domains := (v_preview #>> '{counts,domains}')::bigint;
  v_contacts := (v_preview #>> '{counts,contacts}')::bigint;

  perform 1 from public.clients
  where id = p_source_client_id and workspace_id = v_workspace_id
  for update;
  perform 1 from public.clients
  where id = p_target_client_id and workspace_id = v_workspace_id
  for update;

  select * into strict v_source
  from public.clients
  where id = p_source_client_id and workspace_id = v_workspace_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'charge_id', charge.id,
        'client_service_id', charge.client_service_id
      )
    ),
    '[]'::jsonb
  )
  into v_service_links
  from public.charges as charge
  where charge.workspace_id = v_workspace_id
    and charge.client_id = p_source_client_id
    and charge.client_service_id is not null;

  select coalesce(
    jsonb_agg(jsonb_build_object('id', service.id, 'client_entity_id', service.client_entity_id)),
    '[]'::jsonb
  )
  into v_service_entity_links
  from public.client_services as service
  where service.workspace_id = v_workspace_id
    and service.client_id = p_source_client_id
    and service.client_entity_id is not null;

  select coalesce(
    jsonb_agg(jsonb_build_object('id', charge.id, 'client_entity_id', charge.client_entity_id)),
    '[]'::jsonb
  )
  into v_charge_entity_links
  from public.charges as charge
  where charge.workspace_id = v_workspace_id
    and charge.client_id = p_source_client_id
    and charge.client_entity_id is not null;

  select coalesce(
    jsonb_agg(jsonb_build_object('id', expense.id, 'client_entity_id', expense.client_entity_id)),
    '[]'::jsonb
  )
  into v_expense_entity_links
  from public.expenses as expense
  where expense.workspace_id = v_workspace_id
    and expense.client_id = p_source_client_id
    and expense.client_entity_id is not null;

  select coalesce(
    jsonb_agg(jsonb_build_object('id', domain_row.id, 'client_entity_id', domain_row.client_entity_id)),
    '[]'::jsonb
  )
  into v_domain_entity_links
  from public.domains as domain_row
  where domain_row.workspace_id = v_workspace_id
    and domain_row.client_id = p_source_client_id
    and domain_row.client_entity_id is not null;

  select coalesce(array_agg(charge.id), array[]::uuid[])
  into v_moved_charge_ids
  from public.charges as charge
  where charge.workspace_id = v_workspace_id
    and charge.client_id = p_source_client_id;

  select coalesce(array_agg(expense.id), array[]::uuid[])
  into v_moved_expense_ids
  from public.expenses as expense
  where expense.workspace_id = v_workspace_id
    and expense.client_id = p_source_client_id;

  -- FK composta charges↔services: desvincula antes de mudar client_id.
  update public.charges
  set
    client_service_id = null,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id
    and client_service_id is not null;

  -- FK composta (workspace, client, entity): anula entity nos filhos antes de mover entities.
  update public.client_services
  set
    client_entity_id = null,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id
    and client_entity_id is not null;

  update public.charges
  set
    client_entity_id = null,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id
    and client_entity_id is not null;

  update public.expenses
  set
    client_entity_id = null,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id
    and client_entity_id is not null;

  update public.domains
  set
    client_entity_id = null,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id
    and client_entity_id is not null;

  -- Conflito de nome ativo no destino: renomeia a origem, nunca sobrescreve o destino.
  for v_entity in
    select entity.id, entity.display_name
    from public.client_entities as entity
    where entity.workspace_id = v_workspace_id
      and entity.client_id = p_source_client_id
      and entity.archived_at is null
      and entity.status <> 'archived'
      and exists (
        select 1
        from public.client_entities as target_entity
        where target_entity.workspace_id = v_workspace_id
          and target_entity.client_id = p_target_client_id
          and target_entity.archived_at is null
          and target_entity.status <> 'archived'
          and lower(btrim(target_entity.display_name)) = lower(btrim(entity.display_name))
      )
    order by entity.id
    for update
  loop
    v_new_name := btrim(v_entity.display_name) || ' (transferido)';
    if char_length(v_new_name) > 160 then
      v_new_name := left(btrim(v_entity.display_name), 146) || ' (transferido)';
    end if;

    if exists (
      select 1 from public.client_entities as target_entity
      where target_entity.workspace_id = v_workspace_id
        and target_entity.client_id = p_target_client_id
        and target_entity.archived_at is null
        and target_entity.status <> 'archived'
        and lower(btrim(target_entity.display_name)) = lower(btrim(v_new_name))
    ) or exists (
      select 1 from public.client_entities as sibling
      where sibling.workspace_id = v_workspace_id
        and sibling.client_id = p_source_client_id
        and sibling.id <> v_entity.id
        and sibling.archived_at is null
        and sibling.status <> 'archived'
        and lower(btrim(sibling.display_name)) = lower(btrim(v_new_name))
    ) then
      v_suffix := format(' (de %s)', btrim(v_source.name));
      if char_length(btrim(v_entity.display_name) || v_suffix) <= 160 then
        v_new_name := btrim(v_entity.display_name) || v_suffix;
      else
        v_new_name := left(btrim(v_entity.display_name), greatest(2, 160 - char_length(v_suffix)))
          || v_suffix;
      end if;
    end if;

    if exists (
      select 1 from public.client_entities as target_entity
      where target_entity.workspace_id = v_workspace_id
        and target_entity.client_id = p_target_client_id
        and target_entity.archived_at is null
        and target_entity.status <> 'archived'
        and lower(btrim(target_entity.display_name)) = lower(btrim(v_new_name))
    ) or exists (
      select 1 from public.client_entities as sibling
      where sibling.workspace_id = v_workspace_id
        and sibling.client_id = p_source_client_id
        and sibling.id <> v_entity.id
        and sibling.archived_at is null
        and sibling.status <> 'archived'
        and lower(btrim(sibling.display_name)) = lower(btrim(v_new_name))
    ) then
      v_suffix := ' (t' || left(replace(v_entity.id::text, '-', ''), 8) || ')';
      v_new_name := left(btrim(v_entity.display_name), greatest(2, 160 - char_length(v_suffix)))
        || v_suffix;
    end if;

    update public.client_entities
    set
      display_name = v_new_name,
      updated_by = v_user_id,
      updated_at = statement_timestamp()
    where id = v_entity.id
      and workspace_id = v_workspace_id;

    v_renamed_count := v_renamed_count + 1;
  end loop;

  update public.client_entities
  set
    client_id = p_target_client_id,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

  update public.client_services as service
  set
    client_id = p_target_client_id,
    client_entity_id = (link.item ->> 'client_entity_id')::uuid,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  from jsonb_array_elements(v_service_entity_links) as link(item)
  where service.id = (link.item ->> 'id')::uuid
    and service.workspace_id = v_workspace_id;

  update public.client_services
  set
    client_id = p_target_client_id,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

  update public.charges as charge
  set
    client_id = p_target_client_id,
    client_service_id = (link.item ->> 'client_service_id')::uuid,
    client_entity_id = coalesce(
      (
        select (entity_link.item ->> 'client_entity_id')::uuid
        from jsonb_array_elements(v_charge_entity_links) as entity_link(item)
        where (entity_link.item ->> 'id')::uuid = charge.id
        limit 1
      ),
      charge.client_entity_id
    ),
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  from jsonb_array_elements(v_service_links) as link(item)
  where charge.id = (link.item ->> 'charge_id')::uuid
    and charge.workspace_id = v_workspace_id;

  update public.charges as charge
  set
    client_id = p_target_client_id,
    client_entity_id = (link.item ->> 'client_entity_id')::uuid,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  from jsonb_array_elements(v_charge_entity_links) as link(item)
  where charge.id = (link.item ->> 'id')::uuid
    and charge.workspace_id = v_workspace_id
    and charge.client_id = p_source_client_id;

  update public.charges
  set
    client_id = p_target_client_id,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

  update public.expenses as expense
  set
    client_id = p_target_client_id,
    client_entity_id = (link.item ->> 'client_entity_id')::uuid,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  from jsonb_array_elements(v_expense_entity_links) as link(item)
  where expense.id = (link.item ->> 'id')::uuid
    and expense.workspace_id = v_workspace_id;

  update public.expenses
  set
    client_id = p_target_client_id,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

  update public.domains as domain_row
  set
    client_id = p_target_client_id,
    client_entity_id = (link.item ->> 'client_entity_id')::uuid,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  from jsonb_array_elements(v_domain_entity_links) as link(item)
  where domain_row.id = (link.item ->> 'id')::uuid
    and domain_row.workspace_id = v_workspace_id;

  -- Lembretes e histórico de envios acompanham o cliente; sem isso ficariam presos à origem.
  update public.manual_alerts
  set client_id = p_target_client_id
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

  update public.whatsapp_reminder_deliveries
  set client_id = p_target_client_id
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

  update public.domains
  set
    client_id = p_target_client_id,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

  -- Contratos acompanham o cliente, como os contatos.
  update public.client_contracts
  set
    client_id = p_target_client_id,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

  -- No máximo um contato principal ativo por cliente.
  if exists (
    select 1 from public.client_contacts
    where workspace_id = v_workspace_id
      and client_id = p_target_client_id
      and is_primary
      and archived_at is null
  ) then
    update public.client_contacts
    set
      is_primary = false,
      updated_by = v_user_id,
      updated_at = statement_timestamp()
    where workspace_id = v_workspace_id
      and client_id = p_source_client_id
      and is_primary
      and archived_at is null;
  end if;

  update public.client_contacts
  set
    client_id = p_target_client_id,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

  if not exists (
    select 1 from public.client_services
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) and not exists (
    select 1 from public.charges
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) and not exists (
    select 1 from public.expenses
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) and not exists (
    select 1 from public.domains
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) and not exists (
    select 1 from public.client_entities
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) then
    update public.clients
    set
      commercial_status = 'archived',
      archived_at = statement_timestamp(),
      updated_by = v_user_id,
      updated_at = statement_timestamp(),
      notes = concat_ws(
        E'\n',
        nullif(notes, ''),
        format(
          'Dados transferidos para %s em %s.',
          (v_preview #>> '{target,name}'),
          statement_timestamp()::date
        )
      )
    where workspace_id = v_workspace_id
      and id = p_source_client_id;
    v_source_archived := true;
  end if;

  insert into public.activity_events (
    workspace_id, client_id, actor_user_id, entity_type, entity_id, action, summary, event_data
  ) values (
    v_workspace_id,
    p_target_client_id,
    v_user_id,
    'client',
    p_target_client_id,
    'client.data_transferred',
    format(
      'Dados de "%s" transferidos para "%s".',
      (v_preview #>> '{source,name}'),
      (v_preview #>> '{target,name}')
    ),
    jsonb_build_object(
      'source_client_id', p_source_client_id,
      'target_client_id', p_target_client_id,
      'source_archived', v_source_archived,
      'renamed_entities', v_renamed_count,
      'moved', jsonb_build_object(
        'entities', v_entities,
        'services', v_services,
        'charges', v_before_charges,
        'expenses', v_expenses,
        'domains', v_domains,
        'contacts', v_contacts
      ),
      'preserved', jsonb_build_object(
        'activity_events', (
          select count(*) from public.activity_events
          where workspace_id = v_workspace_id and client_id = p_source_client_id
        )
      )
    )
  );

  select coalesce(sum(charge.company_revenue
    + case when charge.additional_fee_is_revenue then charge.additional_fee else 0 end), 0)
  into v_after_own
  from public.charges as charge
  where charge.workspace_id = v_workspace_id
    and charge.id = any (v_moved_charge_ids)
    and charge.status = 'paid';

  select coalesce(sum(charge.media_budget
    + case when charge.additional_fee_is_revenue then 0 else charge.additional_fee end), 0)
  into v_after_media
  from public.charges as charge
  where charge.workspace_id = v_workspace_id
    and charge.id = any (v_moved_charge_ids)
    and charge.status <> 'cancelled';

  select coalesce(sum(expense.amount), 0)
  into v_after_expenses
  from public.expenses as expense
  where expense.workspace_id = v_workspace_id
    and expense.id = any (v_moved_expense_ids)
    and expense.status = 'paid';

  select count(*)
  into v_after_charges
  from public.charges as charge
  where charge.workspace_id = v_workspace_id
    and charge.id = any (v_moved_charge_ids);

  if exists (
    select 1 from public.charges
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) or exists (
    select 1 from public.client_services
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) or exists (
    select 1 from public.expenses
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) or exists (
    select 1 from public.domains
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) or exists (
    select 1 from public.client_entities
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) or exists (
    select 1 from public.client_contacts
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) or exists (
    select 1 from public.client_contracts
    where workspace_id = v_workspace_id and client_id = p_source_client_id
  ) then
    raise exception 'transfer left records on source client'
      using errcode = 'P0001';
  end if;

  if v_after_own is distinct from v_before_own
    or v_after_media is distinct from v_before_media
    or v_after_expenses is distinct from v_before_expenses
    or v_after_charges is distinct from v_before_charges then
    raise exception 'transfer totals mismatch'
      using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'ok', true,
    'source_client_id', p_source_client_id,
    'target_client_id', p_target_client_id,
    'source_archived', v_source_archived,
    'renamed_entities', v_renamed_count,
    'totals', jsonb_build_object(
      'own_received', v_after_own,
      'media', v_after_media,
      'expenses_paid', v_after_expenses,
      'charges', v_after_charges
    )
  );
end;
$$;
