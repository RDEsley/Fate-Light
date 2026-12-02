-- ADR-0028: a agenda de um serviço recorrente não some nem anda para trás.
--
-- Antes, a cobrança seguinte só nascia na quitação. Cancelar a cobrança do ciclo, quitar com o
-- serviço pausado e retomar, ou quitar ciclos fora de ordem deixavam o serviço ativo sem
-- cobrança pendente, ou faziam o "próximo vencimento" recuar e duplicar um ciclo. Esta
-- migration concentra a criação do ciclo em funções privadas e as usa na quitação, no
-- cancelamento, na mudança de situação do serviço e na reposição manual do ciclo.

-- Cria a cobrança pendente do serviço na data pedida, se o serviço pode gerar ciclo e a data
-- ainda não tem cobrança válida. O valor segue a promoção ainda não consumida, como na quitação.
create function private.insert_service_cycle(
  p_service_id uuid,
  p_due_date date,
  p_client_entity_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service public.client_services%rowtype;
begin
  select service.*
  into v_service
  from public.client_services as service
  where service.id = p_service_id;

  if v_service.id is null
    or p_due_date is null
    or v_service.status <> 'active'
    or v_service.billing_type = 'single' then
    return false;
  end if;

  -- ADR-0015: cliente em lista negra (ou arquivado) não gera cobranças novas.
  if exists (
    select 1
    from public.clients as client
    where client.workspace_id = v_service.workspace_id
      and client.id = v_service.client_id
      and client.commercial_status in ('blacklist', 'archived')
  ) then
    return false;
  end if;

  if exists (
    select 1
    from public.charges as charge
    where charge.client_service_id = v_service.id
      and charge.workspace_id = v_service.workspace_id
      and charge.due_date = p_due_date
      and charge.status <> 'cancelled'
  ) then
    return false;
  end if;

  insert into public.charges (
    workspace_id, client_id, client_entity_id, client_service_id, description, due_date,
    company_revenue, media_budget, additional_fee, additional_fee_is_revenue, status
  ) values (
    v_service.workspace_id, v_service.client_id,
    coalesce(v_service.client_entity_id, p_client_entity_id), v_service.id, v_service.name,
    p_due_date,
    case
      when v_service.promotional_price is not null
        and v_service.promotional_cycles_used < v_service.promotional_cycles
        then v_service.promotional_price
      else v_service.company_revenue
    end,
    v_service.media_budget, v_service.additional_fee, v_service.additional_fee_is_revenue,
    'pending'
  );

  return true;
end;
$$;

revoke all on function private.insert_service_cycle(uuid, date, uuid)
  from public, anon, authenticated, service_role;

-- Repõe o ciclo de um serviço ativo que ficou sem cobrança pendente (retomada, reativação ou
-- reposição manual). Parte do "próximo vencimento" e pula datas que já tiveram cobrança, paga
-- ou cancelada, e datas passadas: retroativos não são criados em silêncio (D-02 do ADR-0028).
-- Quem chama já travou o serviço.
create function private.resume_service_cycle(p_service_id uuid)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service public.client_services%rowtype;
  v_today date;
  v_next date;
  v_day integer;
  v_guard integer := 0;
begin
  select service.*
  into v_service
  from public.client_services as service
  where service.id = p_service_id;

  if v_service.id is null
    or v_service.status <> 'active'
    or v_service.billing_type = 'single'
    or v_service.next_due_date is null
    or exists (
      select 1
      from public.charges as charge
      where charge.client_service_id = v_service.id
        and charge.workspace_id = v_service.workspace_id
        and charge.status = 'pending'
    ) then
    return null;
  end if;

  select (statement_timestamp() at time zone workspace.timezone)::date
  into v_today
  from public.workspaces as workspace
  where workspace.id = v_service.workspace_id;

  -- O dia da série vem da última cobrança válida; sem ela, do próprio "próximo vencimento".
  select charge.billing_day
  into v_day
  from public.charges as charge
  where charge.client_service_id = v_service.id
    and charge.workspace_id = v_service.workspace_id
    and charge.status <> 'cancelled'
  order by charge.due_date desc
  limit 1;
  v_day := coalesce(v_day, extract(day from v_service.next_due_date)::integer);

  v_next := v_service.next_due_date;
  while v_guard < 1000
    and (
      v_next < coalesce(v_today, current_date)
      or exists (
        select 1
        from public.charges as charge
        where charge.client_service_id = v_service.id
          and charge.workspace_id = v_service.workspace_id
          and charge.due_date = v_next
      )
    ) loop
    v_next := private.next_billing_date(v_next, v_service.billing_type, v_day);
    v_guard := v_guard + 1;
  end loop;

  update public.client_services
  set next_due_date = v_next
  where id = v_service.id;

  if private.insert_service_cycle(v_service.id, v_next) then
    return v_next;
  end if;
  return null;
end;
$$;

revoke all on function private.resume_service_cycle(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.settle_charge_and_schedule_next(
  p_charge_id uuid,
  p_payment_method text,
  p_paid_on date default null
)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_charge public.charges%rowtype;
  v_service public.client_services%rowtype;
  v_next_due_date date;
  v_last public.charges%rowtype;
  v_should_schedule boolean := false;
  v_promotion_cycles_used smallint;
begin
  select charge.*
  into v_charge
  from public.charges as charge
  where charge.id = p_charge_id
    and charge.status = 'pending'
  for update;

  if v_charge.id is null
    or (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_charge.workspace_id)) then
    raise insufficient_privilege using message = 'pending workspace charge required';
  end if;

  -- O pagamento pode ter chegado antes de ser registrado; o futuro não é aceito.
  if p_paid_on is not null and p_paid_on > current_date + 1 then
    raise check_violation using message = 'payment date cannot be in the future';
  end if;

  update public.charges
  set
    paid_at = coalesce((p_paid_on + time '12:00') at time zone 'UTC', statement_timestamp()),
    payment_method = btrim(p_payment_method),
    status = 'paid'
  where id = v_charge.id;

  if v_charge.client_service_id is null then
    return null;
  end if;

  -- Pausado também é travado: o ciclo pago conta na promoção e a retomada parte daqui.
  select service.*
  into v_service
  from public.client_services as service
  where service.id = v_charge.client_service_id
    and service.workspace_id = v_charge.workspace_id
    and service.status in ('active', 'paused')
  for update;

  if v_service.id is null or v_service.billing_type = 'single' then
    return null;
  end if;

  v_promotion_cycles_used := case
    when v_service.promotional_price is not null
      then least(v_service.promotional_cycles_used + 1, v_service.promotional_cycles)
    else 0
  end;

  if exists (
    select 1
    from public.charges as charge
    where charge.client_service_id = v_service.id
      and charge.workspace_id = v_service.workspace_id
      and charge.id <> v_charge.id
      and charge.status <> 'cancelled'
      and charge.due_date > v_charge.due_date
  ) then
    -- Quitação fora de ordem: a agenda já passou deste vencimento e não recua. Ela segue na
    -- menor pendente posterior; se todas as posteriores já foram pagas, depois da última.
    select min(charge.due_date)
    into v_next_due_date
    from public.charges as charge
    where charge.client_service_id = v_service.id
      and charge.workspace_id = v_service.workspace_id
      and charge.status = 'pending'
      and charge.due_date > v_charge.due_date;

    if v_next_due_date is null then
      select charge.*
      into v_last
      from public.charges as charge
      where charge.client_service_id = v_service.id
        and charge.workspace_id = v_service.workspace_id
        and charge.status <> 'cancelled'
      order by charge.due_date desc
      limit 1;
      v_next_due_date := private.next_billing_date(
        v_last.due_date, v_service.billing_type, v_last.billing_day
      );
      v_should_schedule := true;
    end if;
  else
    v_next_due_date := private.next_billing_date(
      v_charge.due_date, v_service.billing_type, v_charge.billing_day
    );
    v_should_schedule := true;
  end if;

  update public.client_services
  set
    next_due_date = v_next_due_date,
    promotional_cycles_used = v_promotion_cycles_used
  where id = v_service.id;

  -- Serviço pausado não gera cobrança; a retomada cria o ciclo a partir desta data.
  if v_should_schedule and v_service.status = 'active' then
    perform private.insert_service_cycle(v_service.id, v_next_due_date, v_charge.client_entity_id);
  end if;

  return v_next_due_date;
end;
$$;

-- Cancela uma cobrança pendente. Se ela era o ciclo atual de um serviço recorrente, a agenda
-- passa para o ciclo seguinte e, quando pedido, a cobrança dele já é criada (D-01). O ciclo
-- cancelado não consome promoção.
create function public.cancel_charge(
  p_charge_id uuid,
  p_reason_code text,
  p_reason text,
  p_schedule_next boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_charge public.charges%rowtype;
  v_service public.client_services%rowtype;
  v_next_due_date date;
  v_scheduled boolean := false;
begin
  select charge.*
  into v_charge
  from public.charges as charge
  where charge.id = p_charge_id
  for update;

  if v_charge.id is null
    or (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_charge.workspace_id)) then
    raise insufficient_privilege using message = 'workspace charge required';
  end if;

  if v_charge.status <> 'pending' then
    return jsonb_build_object('status', 'not_pending');
  end if;

  update public.charges
  set
    status = 'cancelled',
    cancel_reason_code = p_reason_code,
    cancel_reason = btrim(p_reason),
    cancelled_at = statement_timestamp()
  where id = v_charge.id;

  if v_charge.client_service_id is not null then
    select service.*
    into v_service
    from public.client_services as service
    where service.id = v_charge.client_service_id
      and service.workspace_id = v_charge.workspace_id
    for update;
  end if;

  -- Só o ciclo atual move a agenda: cancelar um atraso antigo, com ciclo posterior já criado,
  -- não mexe no próximo vencimento.
  if v_service.id is not null
    and v_service.billing_type <> 'single'
    and v_service.status <> 'ended'
    and not exists (
      select 1
      from public.charges as charge
      where charge.client_service_id = v_service.id
        and charge.workspace_id = v_service.workspace_id
        and charge.status <> 'cancelled'
        and charge.due_date > v_charge.due_date
    ) then
    v_next_due_date := private.next_billing_date(
      v_charge.due_date, v_service.billing_type, v_charge.billing_day
    );

    update public.client_services
    set next_due_date = v_next_due_date
    where id = v_service.id;

    if coalesce(p_schedule_next, true) then
      v_scheduled := private.insert_service_cycle(
        v_service.id, v_next_due_date, v_charge.client_entity_id
      );
    end if;
  end if;

  return jsonb_build_object(
    'status', 'cancelled',
    'client_id', v_charge.client_id,
    'next_due_date', v_next_due_date,
    'scheduled', v_scheduled
  );
end;
$$;

revoke all on function public.cancel_charge(uuid, text, text, boolean) from public, anon;
grant execute on function public.cancel_charge(uuid, text, text, boolean) to authenticated;

-- Muda a situação do serviço. Voltar a ativo (retomar uma pausa ou reativar) repõe o ciclo
-- quando não há cobrança pendente, no primeiro vencimento de hoje em diante (D-02).
create function public.set_client_service_state(p_service_id uuid, p_state text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service public.client_services%rowtype;
  v_next_due_date date;
begin
  if p_state is null or p_state not in ('active', 'paused', 'ended') then
    raise invalid_parameter_value using message = 'invalid service state';
  end if;

  select service.*
  into v_service
  from public.client_services as service
  where service.id = p_service_id
  for update;

  if v_service.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_service.workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  update public.client_services
  set
    status = p_state,
    ended_at = case when p_state = 'ended' then statement_timestamp() else null end
  where id = v_service.id;

  if p_state = 'active' and v_service.status <> 'active' then
    v_next_due_date := private.resume_service_cycle(v_service.id);
  end if;

  return jsonb_build_object(
    'status', 'updated',
    'client_id', v_service.client_id,
    'next_due_date', v_next_due_date,
    'scheduled', v_next_due_date is not null
  );
end;
$$;

revoke all on function public.set_client_service_state(uuid, text) from public, anon;
grant execute on function public.set_client_service_state(uuid, text) to authenticated;

-- Reposição manual: serviço ativo que ficou sem cobrança pendente (cancelamento sem gerar o
-- próximo ciclo, exclusão da cobrança ou dados anteriores a esta migration).
create function public.restore_service_cycle(p_service_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service public.client_services%rowtype;
  v_next_due_date date;
begin
  select service.*
  into v_service
  from public.client_services as service
  where service.id = p_service_id
  for update;

  if v_service.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_service.workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if v_service.status <> 'active' or v_service.billing_type = 'single' then
    return jsonb_build_object('status', 'not_active', 'client_id', v_service.client_id);
  end if;

  if exists (
    select 1
    from public.charges as charge
    where charge.client_service_id = v_service.id
      and charge.workspace_id = v_service.workspace_id
      and charge.status = 'pending'
  ) then
    return jsonb_build_object('status', 'already_pending', 'client_id', v_service.client_id);
  end if;

  v_next_due_date := private.resume_service_cycle(v_service.id);

  return jsonb_build_object(
    'status', case when v_next_due_date is null then 'blocked' else 'scheduled' end,
    'client_id', v_service.client_id,
    'next_due_date', v_next_due_date
  );
end;
$$;

revoke all on function public.restore_service_cycle(uuid) from public, anon;
grant execute on function public.restore_service_cycle(uuid) to authenticated;
