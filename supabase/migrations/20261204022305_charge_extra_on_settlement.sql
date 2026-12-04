-- ADR-0030: valor adicional recebido junto de um pagamento.
--
-- O cliente às vezes paga mais do que a cobrança (comissão por aumento de vendas, gorjeta,
-- reembolso). O extra não reescreve a cobrança que está sendo quitada: vira uma cobrança
-- avulsa própria, já paga na mesma data e forma, com a natureza declarada como o adicional
-- da ADR-0018 (receita própria ou repasse). Assim todo total que já lê cobranças pagas soma o
-- extra pelo mesmo critério, e o vínculo `source_charge_id` mostra de onde ele veio.

alter table public.charges
  add column source_charge_id uuid;

alter table public.charges
  add constraint charges_source_charge_fk
    foreign key (workspace_id, source_charge_id)
    references public.charges (workspace_id, id)
    on delete set null (source_charge_id),
  add constraint charges_source_not_self_check
    check (source_charge_id is null or source_charge_id <> id);

create index charges_source_charge_idx
  on public.charges (source_charge_id)
  where source_charge_id is not null;

comment on column public.charges.source_charge_id is
  'Cobrança paga junto da qual este valor adicional foi recebido. Só a função de quitação grava.';

-- Leitura para a interface mostrar a origem; escrita só pela função de quitação.
grant select (source_charge_id) on table public.charges to authenticated;

drop function public.settle_charge_and_schedule_next(uuid, text, date);

create function public.settle_charge_and_schedule_next(
  p_charge_id uuid,
  p_payment_method text,
  p_paid_on date default null,
  p_extra_amount numeric default null,
  p_extra_is_revenue boolean default true,
  p_extra_description text default null
)
returns date
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_charge public.charges%rowtype;
  v_service public.client_services%rowtype;
  v_next_due_date date;
  v_last public.charges%rowtype;
  v_should_schedule boolean := false;
  v_promotion_cycles_used smallint;
  v_paid_at timestamptz;
  v_extra_description text;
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

  if p_extra_amount is not null
    and (p_extra_amount < 0 or p_extra_amount > 9999999999999.99
      or p_extra_amount <> round(p_extra_amount, 2)) then
    raise check_violation using message = 'extra amount must be a non-negative value in cents';
  end if;

  v_extra_description := nullif(btrim(coalesce(p_extra_description, '')), '');
  if v_extra_description is not null and char_length(v_extra_description) not between 2 and 200 then
    raise check_violation using message = 'extra description must have 2 to 200 characters';
  end if;

  v_paid_at := coalesce((p_paid_on + time '12:00') at time zone 'UTC', statement_timestamp());

  update public.charges
  set
    paid_at = v_paid_at,
    payment_method = btrim(p_payment_method),
    status = 'paid'
  where id = v_charge.id;

  -- Extra recebido junto: cobrança avulsa já paga, sem serviço (não mexe na agenda), com a
  -- mesma data, forma, cliente e empresa/marca da cobrança quitada.
  if coalesce(p_extra_amount, 0) > 0 then
    insert into public.charges (
      workspace_id, client_id, client_entity_id, client_service_id, source_charge_id,
      description, due_date, company_revenue, media_budget, additional_fee,
      additional_fee_is_revenue, status, paid_at, payment_method, notes,
      created_by, updated_by
    )
    values (
      v_charge.workspace_id, v_charge.client_id, v_charge.client_entity_id, null, v_charge.id,
      coalesce(v_extra_description, 'Valor adicional recebido'),
      (v_paid_at at time zone 'UTC')::date, 0, 0, p_extra_amount,
      coalesce(p_extra_is_revenue, true), 'paid', v_paid_at, btrim(p_payment_method),
      left('Recebido junto de "' || v_charge.description || '" (vencimento '
        || to_char(v_charge.due_date, 'DD/MM/YYYY') || ').', 5000),
      (select auth.uid()), (select auth.uid())
    );
  end if;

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

revoke all on function public.settle_charge_and_schedule_next(
  uuid, text, date, numeric, boolean, text
) from public, anon, authenticated;
grant execute on function public.settle_charge_and_schedule_next(
  uuid, text, date, numeric, boolean, text
) to authenticated;

comment on function public.settle_charge_and_schedule_next(
  uuid, text, date, numeric, boolean, text
) is
  'Quita a cobrança, agenda o próximo ciclo do serviço e, se houver, registra o valor adicional '
  'recebido junto como cobrança avulsa paga vinculada por source_charge_id (ADR-0030).';
