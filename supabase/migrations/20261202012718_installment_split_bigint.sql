-- Rateio de parcelas em centavos usava integer: valores acima de R$ 21.474.836,47, aceitos por
-- numeric(15,2), derrubavam a criação, a redivisão e a edição do serviço com "integer out of
-- range". As três funções são as mesmas de antes, com a conta de centavos em bigint.

create or replace function public.apply_service_to_client(
  p_client_id uuid,
  p_service_id uuid,
  p_name text,
  p_description text,
  p_list_price numeric,
  p_discount_type text,
  p_discount_value numeric,
  p_media_budget numeric,
  p_additional_fee numeric,
  p_additional_fee_is_revenue boolean,
  p_billing_type text,
  p_start_date date,
  p_next_due_date date,
  p_installment_count integer,
  p_promotional_price numeric,
  p_promotional_cycles integer,
  p_adjustment_interval_months integer,
  p_adjustment_rate numeric,
  p_notes text,
  p_client_entity_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
  v_service_instance_id uuid;
  v_catalog_service_id uuid;
  v_normalized_name text := btrim(p_name);
  v_company_revenue numeric(15,2);
  v_first_revenue numeric(15,2);
  v_total numeric(15,2);
  v_charge_revenue numeric(15,2);
  v_charge_media numeric(15,2);
  v_charge_additional numeric(15,2);
  v_is_revenue boolean := coalesce(p_additional_fee_is_revenue, true);
  v_entity_id uuid := p_client_entity_id;
  v_index integer;
begin
  select client.workspace_id
  into v_workspace_id
  from public.clients as client
  where client.id = p_client_id
    and client.archived_at is null
    and client.commercial_status in ('active', 'budget', 'pending');

  if v_workspace_id is null
    or (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if v_entity_id is not null and not exists (
    select 1
    from public.client_entities as entity
    where entity.id = v_entity_id
      and entity.workspace_id = v_workspace_id
      and entity.client_id = p_client_id
      and entity.archived_at is null
      and entity.status = 'active'
  ) then
    raise foreign_key_violation using message = 'client entity is not available';
  end if;

  v_company_revenue := round(case p_discount_type
    when 'percentage' then p_list_price * (1 - p_discount_value / 100)
    when 'fixed' then p_list_price - p_discount_value
    else p_list_price
  end, 2);

  if v_company_revenue < 0 then
    raise check_violation using message = 'discount exceeds list price';
  end if;

  if p_service_id is null then
    select service.id
    into v_catalog_service_id
    from public.services as service
    where service.workspace_id = v_workspace_id
      and lower(service.name) = lower(v_normalized_name)
      and service.active
      and service.archived_at is null
    limit 1;

    if v_catalog_service_id is null then
      insert into public.services (
        workspace_id, name, description, active, default_price, default_billing_type,
        default_adjustment_interval_months, default_adjustment_rate
      ) values (
        v_workspace_id, v_normalized_name, nullif(btrim(p_description), ''), true,
        p_list_price, p_billing_type, p_adjustment_interval_months, p_adjustment_rate
      )
      on conflict (workspace_id, lower(name)) where active and archived_at is null do nothing
      returning id into v_catalog_service_id;
    end if;

    if v_catalog_service_id is null then
      select service.id
      into v_catalog_service_id
      from public.services as service
      where service.workspace_id = v_workspace_id
        and lower(service.name) = lower(v_normalized_name)
        and service.active
        and service.archived_at is null
      limit 1;
    end if;
  else
    if not exists (
      select 1 from public.services
      where id = p_service_id and workspace_id = v_workspace_id and active and archived_at is null
    ) then
      raise foreign_key_violation using message = 'catalog service is not available';
    end if;
    v_catalog_service_id := p_service_id;
  end if;

  insert into public.client_services (
    workspace_id, client_id, client_entity_id, service_id, name, description,
    list_price, discount_type, discount_value, company_revenue,
    media_budget, additional_fee, additional_fee_is_revenue, billing_type,
    start_date, next_due_date,
    installment_count, promotional_price, promotional_cycles, promotional_cycles_used,
    adjustment_interval_months, adjustment_rate, next_adjustment_date, status, notes
  ) values (
    v_workspace_id, p_client_id, v_entity_id, v_catalog_service_id, v_normalized_name,
    nullif(btrim(p_description), ''),
    p_list_price, p_discount_type, p_discount_value, v_company_revenue,
    p_media_budget, p_additional_fee, v_is_revenue, p_billing_type,
    p_start_date, p_next_due_date,
    p_installment_count, p_promotional_price, p_promotional_cycles, 0,
    p_adjustment_interval_months, p_adjustment_rate,
    case when p_adjustment_interval_months is null then null
      else private.add_months_clamped(p_start_date, p_adjustment_interval_months) end,
    'active', nullif(btrim(p_notes), '')
  ) returning id into v_service_instance_id;

  v_first_revenue := coalesce(p_promotional_price, v_company_revenue);
  v_total := v_company_revenue + p_media_budget + p_additional_fee;

  if p_billing_type = 'single' then
    if v_total = 0 then
      insert into public.charges (
        workspace_id, client_id, client_entity_id, client_service_id, description, due_date,
        company_revenue, media_budget, additional_fee, additional_fee_is_revenue, status
      ) values (
        v_workspace_id, p_client_id, v_entity_id, v_service_instance_id, v_normalized_name,
        p_next_due_date, 0, 0, 0, v_is_revenue, 'pending'
      );
    else
      if p_installment_count > greatest(
        round(v_company_revenue * 100)::bigint,
        round(p_media_budget * 100)::bigint,
        round(p_additional_fee * 100)::bigint
      ) then
        raise check_violation using message = 'installment count exceeds divisible amount';
      end if;
      for v_index in 1..p_installment_count loop
        v_charge_revenue := (
          floor(v_company_revenue * 100 / p_installment_count)
          + case when v_index <= mod(round(v_company_revenue * 100)::bigint, p_installment_count)
            then 1 else 0 end
        ) / 100;
        v_charge_media := (
          floor(p_media_budget * 100 / p_installment_count)
          + case when v_index <= mod(round(p_media_budget * 100)::bigint, p_installment_count)
            then 1 else 0 end
        ) / 100;
        v_charge_additional := (
          floor(p_additional_fee * 100 / p_installment_count)
          + case when v_index <= mod(round(p_additional_fee * 100)::bigint, p_installment_count)
            then 1 else 0 end
        ) / 100;

        insert into public.charges (
          workspace_id, client_id, client_entity_id, client_service_id, description, due_date,
          company_revenue, media_budget, additional_fee, additional_fee_is_revenue, status
        ) values (
          v_workspace_id, p_client_id, v_entity_id, v_service_instance_id,
          v_normalized_name || case when p_installment_count > 1
            then ' · parcela ' || v_index || '/' || p_installment_count else '' end,
          private.add_months_clamped(p_next_due_date, v_index - 1),
          v_charge_revenue, v_charge_media, v_charge_additional, v_is_revenue, 'pending'
        );
      end loop;
    end if;
  else
    insert into public.charges (
      workspace_id, client_id, client_entity_id, client_service_id, description, due_date,
      company_revenue, media_budget, additional_fee, additional_fee_is_revenue, status
    ) values (
      v_workspace_id, p_client_id, v_entity_id, v_service_instance_id, v_normalized_name, p_next_due_date,
      v_first_revenue, p_media_budget, p_additional_fee, v_is_revenue, 'pending'
    );
  end if;

  return v_service_instance_id;
end;
$$;

create or replace function public.set_client_service_installments(
  p_service_id uuid,
  p_installment_count integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service public.client_services%rowtype;
  v_first_due date;
  v_charge_revenue numeric(15,2);
  v_charge_media numeric(15,2);
  v_charge_additional numeric(15,2);
  v_index integer;
begin
  select service.*
  into v_service
  from public.client_services as service
  where service.id = p_service_id
  for update;

  if v_service.id is null then
    return 'not_found';
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_service.workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if v_service.billing_type <> 'single' or p_installment_count not between 1 and 120 then
    return 'invalid';
  end if;

  if p_installment_count = v_service.installment_count then
    return 'unchanged';
  end if;

  -- Parcela paga é histórico financeiro: a partir dela a divisão não muda mais.
  if exists (
    select 1 from public.charges as charge
    where charge.client_service_id = p_service_id
      and charge.workspace_id = v_service.workspace_id
      and charge.status = 'paid'
  ) then
    return 'locked';
  end if;

  if p_installment_count > 1 and p_installment_count > greatest(
    round(v_service.company_revenue * 100)::bigint,
    round(v_service.media_budget * 100)::bigint,
    round(v_service.additional_fee * 100)::bigint
  ) then
    raise check_violation using message = 'installment count exceeds divisible amount';
  end if;

  select min(charge.due_date)
  into v_first_due
  from public.charges as charge
  where charge.client_service_id = p_service_id
    and charge.workspace_id = v_service.workspace_id
    and charge.status = 'pending';
  v_first_due := coalesce(v_first_due, v_service.next_due_date, current_date);

  delete from public.charges as charge
  where charge.client_service_id = p_service_id
    and charge.workspace_id = v_service.workspace_id
    and charge.status = 'pending';

  for v_index in 1..p_installment_count loop
    v_charge_revenue := (
      floor(v_service.company_revenue * 100 / p_installment_count)
      + case when v_index <= mod(round(v_service.company_revenue * 100)::bigint, p_installment_count)
        then 1 else 0 end
    ) / 100;
    v_charge_media := (
      floor(v_service.media_budget * 100 / p_installment_count)
      + case when v_index <= mod(round(v_service.media_budget * 100)::bigint, p_installment_count)
        then 1 else 0 end
    ) / 100;
    v_charge_additional := (
      floor(v_service.additional_fee * 100 / p_installment_count)
      + case when v_index <= mod(round(v_service.additional_fee * 100)::bigint, p_installment_count)
        then 1 else 0 end
    ) / 100;

    insert into public.charges (
      workspace_id, client_id, client_entity_id, client_service_id, description, due_date,
      company_revenue, media_budget, additional_fee, additional_fee_is_revenue, status
    ) values (
      v_service.workspace_id, v_service.client_id, v_service.client_entity_id, v_service.id,
      v_service.name || case when p_installment_count > 1
        then ' · parcela ' || v_index || '/' || p_installment_count else '' end,
      private.add_months_clamped(v_first_due, v_index - 1),
      v_charge_revenue, v_charge_media, v_charge_additional,
      v_service.additional_fee_is_revenue, 'pending'
    );
  end loop;

  update public.client_services
  set installment_count = p_installment_count
  where id = p_service_id;

  return 'updated';
end;
$$;

create or replace function public.update_client_service(
  p_service_id uuid,
  p_name text,
  p_description text,
  p_list_price numeric,
  p_discount_type text,
  p_discount_value numeric,
  p_media_budget numeric,
  p_additional_fee numeric,
  p_additional_fee_is_revenue boolean,
  p_billing_type text,
  p_next_due_date date,
  p_promotional_price numeric,
  p_promotional_cycles integer,
  p_adjustment_interval_months integer,
  p_adjustment_rate numeric,
  p_notes text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service public.client_services%rowtype;
  v_company_revenue numeric(15,2);
  v_pending_revenue numeric(15,2);
  v_is_revenue boolean := coalesce(p_additional_fee_is_revenue, true);
  v_charge_revenue numeric(15,2);
  v_charge_media numeric(15,2);
  v_charge_additional numeric(15,2);
  v_row record;
begin
  select service.*
  into v_service
  from public.client_services as service
  where service.id = p_service_id
  for update;

  if v_service.id is null then
    return 'not_found';
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_service.workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  v_company_revenue := round(case p_discount_type
    when 'percentage' then p_list_price * (1 - p_discount_value / 100)
    when 'fixed' then p_list_price - p_discount_value
    else p_list_price
  end, 2);

  if v_company_revenue < 0 then
    raise check_violation using message = 'discount exceeds list price';
  end if;

  update public.client_services
  set
    name = btrim(p_name),
    description = nullif(btrim(coalesce(p_description, '')), ''),
    list_price = p_list_price,
    discount_type = p_discount_type,
    discount_value = p_discount_value,
    company_revenue = v_company_revenue,
    media_budget = p_media_budget,
    additional_fee = p_additional_fee,
    additional_fee_is_revenue = v_is_revenue,
    billing_type = p_billing_type,
    next_due_date = p_next_due_date,
    promotional_price = p_promotional_price,
    promotional_cycles = p_promotional_cycles,
    adjustment_interval_months = p_adjustment_interval_months,
    adjustment_rate = p_adjustment_rate,
    -- A data da revisão acompanha o lembrete: some quando ele é desligado, nasce quando é
    -- ligado e é recalculada quando o intervalo muda. Antes ela nunca era tocada aqui, e
    -- desligar o lembrete esbarrava em client_services_adjustment_check.
    next_adjustment_date = case
      when p_adjustment_interval_months is null then null
      when v_service.next_adjustment_date is not null
        and v_service.adjustment_interval_months = p_adjustment_interval_months
        then v_service.next_adjustment_date
      else private.add_months_clamped(current_date, p_adjustment_interval_months)
    end,
    notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_service_id;

  -- Remarcar o próximo vencimento leva junto a cobrança pendente do ciclo atual (a que
  -- estava na data antiga). Só ela: parcelas de venda única e cobranças avulsas não têm
  -- relação com essa data. Se já existir cobrança na data nova, nada é movido para não
  -- duplicar o ciclo.
  if p_billing_type <> 'single'
    and v_service.next_due_date is not null
    and p_next_due_date is not null
    and p_next_due_date <> v_service.next_due_date
    and not exists (
      select 1 from public.charges as charge
      where charge.client_service_id = p_service_id
        and charge.workspace_id = v_service.workspace_id
        and charge.due_date = p_next_due_date
        and charge.status <> 'cancelled'
    ) then
    update public.charges
    set due_date = p_next_due_date
    where client_service_id = p_service_id
      and workspace_id = v_service.workspace_id
      and status = 'pending'
      and due_date = v_service.next_due_date;
  end if;

  if v_service.billing_type = 'single' and v_service.installment_count > 1 then
    -- Cada parcela recebe a fatia da sua posição no novo total, com os centavos de resto
    -- indo para as primeiras — o mesmo rateio que apply_service_to_client usou ao criar.
    -- A posição é contada sobre todas as cobranças não canceladas para que as já pagas
    -- não desloquem o índice das pendentes.
    for v_row in
      select charge.id, charge.status,
             row_number() over (order by charge.due_date, charge.id) as position
      from public.charges as charge
      where charge.client_service_id = p_service_id
        and charge.workspace_id = v_service.workspace_id
        and charge.status <> 'cancelled'
    loop
      if v_row.status <> 'pending' then
        continue;
      end if;

      v_charge_revenue := (
        floor(v_company_revenue * 100 / v_service.installment_count)
        + case when v_row.position
            <= mod(round(v_company_revenue * 100)::bigint, v_service.installment_count)
          then 1 else 0 end
      ) / 100;
      v_charge_media := (
        floor(p_media_budget * 100 / v_service.installment_count)
        + case when v_row.position
            <= mod(round(p_media_budget * 100)::bigint, v_service.installment_count)
          then 1 else 0 end
      ) / 100;
      v_charge_additional := (
        floor(p_additional_fee * 100 / v_service.installment_count)
        + case when v_row.position
            <= mod(round(p_additional_fee * 100)::bigint, v_service.installment_count)
          then 1 else 0 end
      ) / 100;

      update public.charges
      set company_revenue = v_charge_revenue,
          media_budget = v_charge_media,
          additional_fee = v_charge_additional,
          additional_fee_is_revenue = v_is_revenue
      where id = v_row.id;
    end loop;
  else
    -- A pendente é o ciclo de número promotional_cycles_used + 1: ela ainda é promocional
    -- exatamente enquanto os ciclos consumidos não alcançaram o total contratado, que é o
    -- mesmo critério que settle_charge_and_schedule_next aplica ao criar o próximo.
    v_pending_revenue := case
      when p_promotional_price is not null
        and v_service.promotional_cycles_used < coalesce(p_promotional_cycles, 0)
        then p_promotional_price
      else v_company_revenue
    end;

    update public.charges
    set company_revenue = v_pending_revenue,
        media_budget = p_media_budget,
        additional_fee = p_additional_fee,
        additional_fee_is_revenue = v_is_revenue
    where client_service_id = p_service_id
      and workspace_id = v_service.workspace_id
      and status = 'pending';
  end if;

  -- Serviço recorrente ativo sem nenhuma cobrança pendente saiu do ciclo e não volta
  -- sozinho: a próxima cobrança só nasce quando a atual é paga. Ao salvar o serviço, o
  -- ciclo do "próximo vencimento" é reposto, a menos que essa data já tenha cobrança.
  if p_billing_type <> 'single'
    and v_service.status = 'active'
    and p_next_due_date is not null
    and not exists (
      select 1 from public.charges as charge
      where charge.client_service_id = p_service_id
        and charge.workspace_id = v_service.workspace_id
        and (charge.status = 'pending'
          or (charge.due_date = p_next_due_date and charge.status <> 'cancelled'))
    ) then
    insert into public.charges (
      workspace_id, client_id, client_entity_id, client_service_id, description, due_date,
      company_revenue, media_budget, additional_fee, additional_fee_is_revenue, status
    ) values (
      v_service.workspace_id, v_service.client_id, v_service.client_entity_id, p_service_id,
      btrim(p_name), p_next_due_date,
      case
        when p_promotional_price is not null
          and v_service.promotional_cycles_used < coalesce(p_promotional_cycles, 0)
          then p_promotional_price
        else v_company_revenue
      end,
      p_media_budget, p_additional_fee, v_is_revenue, 'pending'
    );
  end if;

  return 'updated';
end;
$$;
