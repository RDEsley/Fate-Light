-- Funções privilegiadas que recebem um id buscavam e travavam a linha (`for update`) antes de
-- conferir o dono do workspace. Com um id de outro workspace, isso travava a linha alheia por
-- um instante e respondia diferente de um id inexistente ("existe, mas não é seu").
-- Agora a busca já filtra pelo workspace do chamador: id alheio é tratado como inexistente e
-- nenhuma linha de outro workspace é travada. O corpo das funções é o vigente, só com o filtro.

CREATE OR REPLACE FUNCTION public.cancel_charge(p_charge_id uuid, p_reason_code text, p_reason text, p_schedule_next boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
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
    and (select private.is_active_workspace_owner(charge.workspace_id))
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
$fn$;

CREATE OR REPLACE FUNCTION public.convert_manual_alert_to_expense(p_alert_id uuid, p_description text, p_category text, p_amount numeric, p_due_date date, p_expense_type text, p_status text, p_client_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text, p_enable_recurrence boolean DEFAULT false, p_client_entity_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_alert public.manual_alerts%rowtype;
  v_result jsonb;
  v_expense_workspace uuid;
begin
  select alert.*
  into v_alert
  from public.manual_alerts as alert
  where alert.id = p_alert_id
    and (select private.is_active_workspace_owner(alert.workspace_id))
  for update;

  if v_alert.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_alert.workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if v_alert.state <> 'open' then
    return jsonb_build_object('status', 'not_open');
  end if;

  if v_alert.charge_id is not null then
    return jsonb_build_object('status', 'not_convertible');
  end if;

  v_result := public.create_expense_with_recurrence(
    p_description, p_category, p_amount, p_due_date, p_expense_type, p_status,
    p_client_id, p_notes, p_enable_recurrence, p_client_entity_id
  );

  -- A despesa precisa nascer no mesmo workspace do lembrete.
  select expense.workspace_id
  into v_expense_workspace
  from public.expenses as expense
  where expense.id = (v_result ->> 'expense_id')::uuid;

  if v_expense_workspace is distinct from v_alert.workspace_id then
    raise insufficient_privilege using message = 'alert and expense must share the workspace';
  end if;

  delete from public.manual_alerts where id = v_alert.id;

  return jsonb_build_object(
    'status', 'converted',
    'expense_id', v_result ->> 'expense_id'
  );
end;
$fn$;

CREATE OR REPLACE FUNCTION public.delete_catalog_service(p_service_id uuid, p_detach boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_workspace_id uuid;
begin
  select service.workspace_id
  into v_workspace_id
  from public.services as service
  where service.id = p_service_id
    and (select private.is_active_workspace_owner(service.workspace_id))
  for update;

  if v_workspace_id is null then
    return 'not_found';
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if exists (
    select 1 from public.client_services
    where workspace_id = v_workspace_id and service_id = p_service_id
  ) then
    if not coalesce(p_detach, false) then
      return 'blocked';
    end if;

    -- Desvincular preserva o trabalho já feito: o serviço do cliente continua
    -- ativo, apenas deixa de apontar para um item de catálogo que não existe mais.
    update public.client_services
    set service_id = null
    where workspace_id = v_workspace_id and service_id = p_service_id;
  end if;

  delete from public.services
  where workspace_id = v_workspace_id and id = p_service_id;

  return 'deleted';
end;
$fn$;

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

CREATE OR REPLACE FUNCTION public.delete_client_service_cascade(p_service_id uuid, p_force boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_workspace_id uuid;
begin
  select service.workspace_id
  into v_workspace_id
  from public.client_services as service
  where service.id = p_service_id
    and (select private.is_active_workspace_owner(service.workspace_id))
  for update;

  if v_workspace_id is null then
    return 'not_found';
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if exists (
    select 1
    from public.fiscal_documents as document
    join public.charges as charge
      on charge.workspace_id = document.workspace_id
      and charge.id = document.charge_id
    where charge.workspace_id = v_workspace_id
      and charge.client_service_id = p_service_id
  ) then
    return 'documents_attached';
  end if;

  if not coalesce(p_force, false) and exists (
    select 1 from public.charges
    where workspace_id = v_workspace_id
      and client_service_id = p_service_id
      and (status = 'paid' or paid_at is not null)
  ) then
    return 'blocked';
  end if;

  delete from public.charges
  where workspace_id = v_workspace_id and client_service_id = p_service_id;

  delete from public.client_services
  where workspace_id = v_workspace_id and id = p_service_id;

  return 'deleted';
end;
$fn$;

CREATE OR REPLACE FUNCTION public.delete_domain_record(p_domain_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_workspace_id uuid;
begin
  select domain.workspace_id
  into v_workspace_id
  from public.domains as domain
  where domain.id = p_domain_id
    and (select private.is_active_workspace_owner(domain.workspace_id))
  for update;

  if v_workspace_id is null then
    return 'not_found';
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  delete from public.domains
  where workspace_id = v_workspace_id and id = p_domain_id;

  return 'deleted';
end;
$fn$;

CREATE OR REPLACE FUNCTION public.delete_paid_financial_record(p_record_type text, p_record_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_workspace_id uuid;
  v_is_paid boolean := false;
  v_object_paths text[];
begin
  if p_record_type is distinct from 'charge'
    and p_record_type is distinct from 'expense' then
    raise invalid_parameter_value using message = 'unsupported record type';
  end if;

  if p_record_type = 'charge' then
    select charge.workspace_id,
           (charge.status = 'paid' or charge.paid_at is not null)
    into v_workspace_id, v_is_paid
    from public.charges as charge
    where charge.id = p_record_id
    and (select private.is_active_workspace_owner(charge.workspace_id))
    for update;
  else
    select expense.workspace_id,
           (expense.status = 'paid' or expense.paid_at is not null)
    into v_workspace_id, v_is_paid
    from public.expenses as expense
    where expense.id = p_record_id
    and (select private.is_active_workspace_owner(expense.workspace_id))
    for update;
  end if;

  if v_workspace_id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if not v_is_paid then
    return jsonb_build_object('status', 'blocked');
  end if;

  if p_record_type = 'charge' then
    select coalesce(array_agg(document.object_path order by document.object_path), array[]::text[])
    into v_object_paths
    from public.fiscal_documents as document
    where document.workspace_id = v_workspace_id
      and document.charge_id = p_record_id;

    delete from public.fiscal_documents
    where workspace_id = v_workspace_id
      and charge_id = p_record_id;

    delete from public.charges
    where workspace_id = v_workspace_id
      and id = p_record_id;
  else
    select coalesce(array_agg(document.object_path order by document.object_path), array[]::text[])
    into v_object_paths
    from public.fiscal_documents as document
    where document.workspace_id = v_workspace_id
      and document.expense_id = p_record_id;

    delete from public.fiscal_documents
    where workspace_id = v_workspace_id
      and expense_id = p_record_id;

    delete from public.expenses
    where workspace_id = v_workspace_id
      and id = p_record_id;
  end if;

  return jsonb_build_object(
    'status', 'deleted',
    'object_paths', to_jsonb(v_object_paths)
  );
end;
$fn$;

CREATE OR REPLACE FUNCTION public.delete_workspace_record(p_record_type text, p_record_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_workspace_id uuid;
  v_group_id uuid;
begin
  case p_record_type
    when 'service' then
      select workspace_id into v_workspace_id
      from public.client_services where id = p_record_id
      and (select private.is_active_workspace_owner(workspace_id)) for update;
    when 'charge' then
      select workspace_id into v_workspace_id
      from public.charges where id = p_record_id
      and (select private.is_active_workspace_owner(workspace_id)) for update;
    when 'expense' then
      select workspace_id, recurrence_group_id
      into v_workspace_id, v_group_id
      from public.expenses where id = p_record_id
      and (select private.is_active_workspace_owner(workspace_id)) for update;
    when 'domain' then
      select workspace_id into v_workspace_id
      from public.domains where id = p_record_id
      and (select private.is_active_workspace_owner(workspace_id)) for update;
    else
      raise invalid_parameter_value using message = 'unsupported record type';
  end case;

  if v_workspace_id is null then
    return 'not_found';
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  case p_record_type
    when 'service' then
      if exists (
        select 1 from public.client_services
        where id = p_record_id and workspace_id = v_workspace_id and status <> 'ended'
      ) or exists (
        select 1 from public.charges
        where workspace_id = v_workspace_id and client_service_id = p_record_id
      ) then
        return 'blocked';
      end if;
      delete from public.client_services
      where id = p_record_id and workspace_id = v_workspace_id;
    when 'charge' then
      if exists (
        select 1 from public.charges
        where id = p_record_id and workspace_id = v_workspace_id
          and (status = 'paid' or paid_at is not null)
          and not (
            client_service_id is null
            and payment_method = 'Histórico'
            and description = 'Histórico anterior ao sistema'
            and notes = 'Valor consolidado informado no cadastro do cliente.'
          )
      ) then
        return 'blocked';
      end if;
      delete from public.charges
      where id = p_record_id and workspace_id = v_workspace_id;
    when 'expense' then
      if exists (
        select 1 from public.expenses
        where id = p_record_id and workspace_id = v_workspace_id
          and (status = 'paid' or paid_at is not null)
      ) then
        return 'blocked';
      end if;

      if v_group_id is not null then
        update public.expenses
        set recurrence_active = false
        where workspace_id = v_workspace_id
          and recurrence_group_id = v_group_id
          and recurrence_active;
      end if;

      delete from public.expenses
      where id = p_record_id and workspace_id = v_workspace_id;
    when 'domain' then
      if exists (
        select 1 from public.domains
        where id = p_record_id and workspace_id = v_workspace_id and status <> 'cancelled'
      ) then
        return 'blocked';
      end if;
      delete from public.domains
      where id = p_record_id and workspace_id = v_workspace_id;
  end case;

  return 'deleted';
end;
$fn$;

CREATE OR REPLACE FUNCTION public.resolve_manual_alert(p_alert_id uuid, p_next_due_on date DEFAULT NULL::date)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_alert public.manual_alerts%rowtype;
begin
  select alert.*
  into v_alert
  from public.manual_alerts as alert
  where alert.id = p_alert_id
    and (select private.is_active_workspace_owner(alert.workspace_id))
  for update;

  if v_alert.id is null then
    return 'not_found';
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_alert.workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if v_alert.state <> 'open' then
    return 'not_open';
  end if;

  update public.manual_alerts
  set state = 'resolved', resolved_at = statement_timestamp()
  where id = v_alert.id;

  if p_next_due_on is null or v_alert.recurrence = 'none' then
    return 'resolved';
  end if;

  if p_next_due_on <= v_alert.due_on then
    raise check_violation using message = 'next occurrence must come after the current one';
  end if;

  insert into public.manual_alerts (
    workspace_id, client_id, title, notes, due_on, severity, recurrence, recurrence_anchor_on
  ) values (
    v_alert.workspace_id, v_alert.client_id, v_alert.title, v_alert.notes, p_next_due_on,
    v_alert.severity, v_alert.recurrence, v_alert.recurrence_anchor_on
  );

  return 'repeated';
end;
$fn$;

CREATE OR REPLACE FUNCTION public.restore_service_cycle(p_service_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_service public.client_services%rowtype;
  v_next_due_date date;
begin
  select service.*
  into v_service
  from public.client_services as service
  where service.id = p_service_id
    and (select private.is_active_workspace_owner(service.workspace_id))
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
$fn$;

CREATE OR REPLACE FUNCTION public.set_client_service_installments(p_service_id uuid, p_installment_count integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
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
    and (select private.is_active_workspace_owner(service.workspace_id))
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
$fn$;

CREATE OR REPLACE FUNCTION public.set_client_service_state(p_service_id uuid, p_state text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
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
    and (select private.is_active_workspace_owner(service.workspace_id))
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
$fn$;

CREATE OR REPLACE FUNCTION public.settle_charge_and_schedule_next(p_charge_id uuid, p_payment_method text, p_paid_on date DEFAULT NULL::date)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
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
    and (select private.is_active_workspace_owner(charge.workspace_id))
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
$fn$;

CREATE OR REPLACE FUNCTION public.settle_expense_and_schedule_next(p_expense_id uuid, p_paid_on date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_expense public.expenses%rowtype;
  v_next_due_date date;
  v_next_id uuid;
  v_scheduled boolean := false;
begin
  select expense.*
  into v_expense
  from public.expenses as expense
  where expense.id = p_expense_id
    and (select private.is_active_workspace_owner(expense.workspace_id))
  for update;

  if v_expense.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_expense.workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  -- O pagamento pode ter chegado antes de ser registrado; o futuro não é aceito.
  if p_paid_on is not null and p_paid_on > current_date + 1 then
    raise check_violation using message = 'payment date cannot be in the future';
  end if;

  if v_expense.status is distinct from 'pending' then
    return jsonb_build_object(
      'status', 'already_settled',
      'expense_id', v_expense.id,
      'next_due_date', null,
      'next_expense_id', null,
      'scheduled', false
    );
  end if;

  update public.expenses
  set
    status = 'paid',
    paid_at = coalesce((p_paid_on + time '12:00') at time zone 'UTC', statement_timestamp())
  where id = v_expense.id
    and workspace_id = v_expense.workspace_id;

  v_expense.status := 'paid';

  if v_expense.expense_type = 'fixed'
    and v_expense.recurrence_active
    and v_expense.recurrence_frequency = 'monthly'
    and v_expense.recurrence_group_id is not null then
    v_next_due_date := private.next_billing_date(
      v_expense.due_date, 'monthly', v_expense.billing_day
    );

    select expense.id
    into v_next_id
    from public.expenses as expense
    where expense.workspace_id = v_expense.workspace_id
      and expense.recurrence_group_id = v_expense.recurrence_group_id
      and expense.due_date = v_next_due_date;

    if v_next_id is null then
      insert into public.expenses (
        workspace_id,
        client_id,
        client_entity_id,
        description,
        category,
        amount,
        due_date,
        status,
        expense_type,
        notes,
        recurrence_group_id,
        recurrence_frequency,
        recurrence_sequence,
        recurrence_active
      ) values (
        v_expense.workspace_id,
        v_expense.client_id,
        v_expense.client_entity_id,
        v_expense.description,
        v_expense.category,
        v_expense.amount,
        v_next_due_date,
        'pending',
        v_expense.expense_type,
        v_expense.notes,
        v_expense.recurrence_group_id,
        v_expense.recurrence_frequency,
        v_expense.recurrence_sequence + 1,
        true
      )
      returning id into v_next_id;

      v_scheduled := true;
    end if;
  end if;

  return jsonb_build_object(
    'status', 'settled',
    'expense_id', v_expense.id,
    'next_due_date', to_jsonb(v_next_due_date),
    'next_expense_id', to_jsonb(v_next_id),
    'scheduled', v_scheduled
  );
end;
$fn$;

CREATE OR REPLACE FUNCTION public.stop_expense_recurrence(p_expense_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_workspace_id uuid;
  v_group_id uuid;
  v_updated integer := 0;
begin
  select expense.workspace_id, expense.recurrence_group_id
  into v_workspace_id, v_group_id
  from public.expenses as expense
  where expense.id = p_expense_id
    and (select private.is_active_workspace_owner(expense.workspace_id))
  for update;

  if v_workspace_id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if v_group_id is null then
    return jsonb_build_object('status', 'not_recurring');
  end if;

  update public.expenses
  set recurrence_active = false
  where workspace_id = v_workspace_id
    and recurrence_group_id = v_group_id
    and recurrence_active;

  get diagnostics v_updated = row_count;

  return jsonb_build_object(
    'status', 'stopped',
    'recurrence_group_id', v_group_id,
    'updated', v_updated
  );
end;
$fn$;

CREATE OR REPLACE FUNCTION public.update_client_service(p_service_id uuid, p_name text, p_description text, p_list_price numeric, p_discount_type text, p_discount_value numeric, p_media_budget numeric, p_additional_fee numeric, p_additional_fee_is_revenue boolean, p_billing_type text, p_next_due_date date, p_promotional_price numeric, p_promotional_cycles integer, p_adjustment_interval_months integer, p_adjustment_rate numeric, p_notes text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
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
    and (select private.is_active_workspace_owner(service.workspace_id))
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
$fn$;

