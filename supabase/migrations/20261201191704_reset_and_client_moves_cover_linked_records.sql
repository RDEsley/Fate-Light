-- Três rotinas escritas antes de existirem empresas/marcas, lembretes vinculados e envios por
-- WhatsApp são atualizadas para alcançá-los. Assinaturas, grants e demais regras não mudam.

-- "EXCLUIR TUDO" falhava na FK de client_entities em qualquer workspace com empresa/marca e
-- deixava para trás os lembretes avulsos.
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

create or replace function public.consolidate_client_into_entity(
  p_source_client_id uuid,
  p_target_client_id uuid,
  p_entity_display_name text,
  p_entity_type text default 'company',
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
  v_entity_id uuid;
  v_entity_name text := btrim(coalesce(p_entity_display_name, ''));
  v_entity_type text := coalesce(nullif(btrim(p_entity_type), ''), 'company');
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
  v_services bigint;
  v_expenses bigint;
  v_domains bigint;
  v_contacts bigint;
  v_service_links jsonb := '[]'::jsonb;
  v_moved_charge_ids uuid[] := array[]::uuid[];
  v_moved_expense_ids uuid[] := array[]::uuid[];
begin
  if coalesce(p_confirmation, '') is distinct from 'CONSOLIDAR' then
    return jsonb_build_object('ok', false, 'reason', 'confirmation_required');
  end if;

  if v_entity_type not in ('company', 'brand', 'project', 'other') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_entity_type');
  end if;

  if char_length(v_entity_name) < 2 or char_length(v_entity_name) > 160 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_display_name');
  end if;

  v_preview := public.preview_consolidate_client_into_entity(p_source_client_id, p_target_client_id);
  if coalesce((v_preview ->> 'ok')::boolean, false) is not true then
    return v_preview;
  end if;

  v_workspace_id := (v_preview ->> 'workspace_id')::uuid;
  v_before_own := (v_preview #>> '{totals,own_received}')::numeric;
  v_before_media := (v_preview #>> '{totals,media}')::numeric;
  v_before_expenses := (v_preview #>> '{totals,expenses_paid}')::numeric;
  v_before_charges := (v_preview #>> '{counts,charges}')::bigint;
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

  select entity.id
  into v_entity_id
  from public.client_entities as entity
  where entity.workspace_id = v_workspace_id
    and entity.client_id = p_target_client_id
    and lower(btrim(entity.display_name)) = lower(v_entity_name)
    and entity.archived_at is null
    and entity.status <> 'archived'
  limit 1;

  if v_entity_id is null then
    insert into public.client_entities (
      workspace_id, client_id, entity_type, display_name, legal_name, tax_id,
      website, email, phone, notes, status, created_by, updated_by
    ) values (
      v_workspace_id, p_target_client_id, v_entity_type, v_entity_name,
      null,
      v_source.tax_id, v_source.website, v_source.email, v_source.phone,
      nullif(concat_ws(E'\n', nullif(v_source.trade_name, ''), nullif(v_source.notes, '')), ''),
      'active', v_user_id, v_user_id
    )
    returning id into v_entity_id;
  else
    update public.client_entities
    set
      tax_id = coalesce(tax_id, v_source.tax_id),
      website = coalesce(website, v_source.website),
      email = coalesce(email, v_source.email),
      phone = coalesce(phone, v_source.phone),
      notes = coalesce(notes,
        nullif(concat_ws(E'\n', nullif(v_source.trade_name, ''), nullif(v_source.notes, '')), ''))
    where id = v_entity_id and workspace_id = v_workspace_id;
  end if;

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

  update public.charges
  set
    client_service_id = null,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id
    and client_service_id is not null;

  update public.client_services
  set
    client_id = p_target_client_id,
    client_entity_id = v_entity_id,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

  update public.charges as charge
  set
    client_id = p_target_client_id,
    client_entity_id = v_entity_id,
    client_service_id = (link.item ->> 'client_service_id')::uuid,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  from jsonb_array_elements(v_service_links) as link(item)
  where charge.id = (link.item ->> 'charge_id')::uuid
    and charge.workspace_id = v_workspace_id;

  update public.charges
  set
    client_id = p_target_client_id,
    client_entity_id = v_entity_id,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

  update public.expenses
  set
    client_id = p_target_client_id,
    client_entity_id = v_entity_id,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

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
    client_entity_id = v_entity_id,
    updated_by = v_user_id,
    updated_at = statement_timestamp()
  where workspace_id = v_workspace_id
    and client_id = p_source_client_id;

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
        'Consolidado em %s como empresa/marca "%s" em %s.',
        (v_preview #>> '{target,name}'),
        v_entity_name,
        statement_timestamp()::date
      )
    )
  where workspace_id = v_workspace_id
    and id = p_source_client_id;

  insert into public.activity_events (
    workspace_id, client_id, actor_user_id, entity_type, entity_id, action, summary, event_data
  ) values (
    v_workspace_id,
    p_target_client_id,
    v_user_id,
    'client',
    p_target_client_id,
    'client.consolidated',
    format(
      'Cliente "%s" consolidado como %s "%s".',
      (v_preview #>> '{source,name}'),
      v_entity_type,
      v_entity_name
    ),
    jsonb_build_object(
      'source_client_id', p_source_client_id,
      'target_client_id', p_target_client_id,
      'client_entity_id', v_entity_id,
      'entity_display_name', v_entity_name,
      'moved', jsonb_build_object(
        'services', v_services,
        'charges', v_before_charges,
        'expenses', v_expenses,
        'domains', v_domains
      ),
      'preserved', jsonb_build_object(
        'contacts', v_contacts,
        'activity_events', (select count(*) from public.activity_events
          where workspace_id = v_workspace_id and client_id = p_source_client_id)
      ),
      'copied_fields', jsonb_strip_nulls(jsonb_build_object(
        'trade_name', v_source.trade_name,
        'tax_id', v_source.tax_id,
        'website', v_source.website,
        'email', v_source.email,
        'phone', v_source.phone,
        'notes', v_source.notes
      ))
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
  ) then
    raise exception 'consolidation left records on source client'
      using errcode = 'P0001';
  end if;

  if v_after_own is distinct from v_before_own
    or v_after_media is distinct from v_before_media
    or v_after_expenses is distinct from v_before_expenses
    or v_after_charges is distinct from v_before_charges then
    raise exception 'consolidation totals mismatch'
      using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'ok', true,
    'client_entity_id', v_entity_id,
    'source_client_id', p_source_client_id,
    'target_client_id', p_target_client_id,
    'totals', jsonb_build_object(
      'own_received', v_after_own,
      'media', v_after_media,
      'expenses_paid', v_after_expenses,
      'charges', v_after_charges
    )
  );
end;
$$;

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
