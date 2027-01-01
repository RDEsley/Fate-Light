-- Planejamento do dinheiro (ADR-0044): saldo informado, destinos, separações e dívidas. Separar
-- é mover dinheiro entre destinos; nada aqui cria receita, despesa ou linha de extrato.

create table public.financial_plans (
  workspace_id uuid primary key references public.workspaces (id) on delete restrict,
  profile text not null default 'balanced',
  company_spending numeric(14, 2),
  personal_spending numeric(14, 2),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  constraint financial_plans_profile_check check (profile in ('cautious', 'balanced', 'growth')),
  constraint financial_plans_company_check check (company_spending >= 0),
  constraint financial_plans_personal_check check (personal_spending >= 0)
);

-- Cada conferência de saldo. `day_*` guarda o que já estava registrado naquele dia: esses
-- lançamentos fazem parte do valor informado e não podem ser somados de novo.
create table public.balance_checks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  checked_on date not null,
  amount numeric(14, 2) not null,
  third_party_amount numeric(14, 2) not null default 0,
  estimated_amount numeric(14, 2),
  day_received numeric(14, 2) not null default 0,
  day_paid numeric(14, 2) not null default 0,
  day_third_party numeric(14, 2) not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid default auth.uid(),
  constraint balance_checks_amount_check check (amount >= 0),
  constraint balance_checks_third_party_check check (third_party_amount between 0 and amount)
);
create index balance_checks_latest_idx on public.balance_checks (workspace_id, created_at desc);

-- Verba de mídia ou repasse que já foi usado ou entregue: sai do saldo e do dinheiro de terceiros.
create table public.third_party_releases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  request_id uuid not null,
  amount numeric(14, 2) not null,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid default auth.uid(),
  constraint third_party_releases_request_unique unique (workspace_id, request_id),
  constraint third_party_releases_amount_check check (amount > 0)
);

create table public.money_destinations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  kind text not null,
  name text not null,
  balance numeric(14, 2) not null default 0,
  target_amount numeric(14, 2),
  target_date date,
  monthly_plan numeric(14, 2),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  constraint money_destinations_workspace_id_id_unique unique (workspace_id, id),
  constraint money_destinations_kind_check
    check (kind in ('bills', 'living', 'reserve', 'investment', 'goal')),
  constraint money_destinations_name_check check (char_length(btrim(name)) between 2 and 60),
  constraint money_destinations_balance_check check (balance >= 0),
  constraint money_destinations_target_check check (target_amount > 0),
  constraint money_destinations_plan_check check (monthly_plan >= 0),
  constraint money_destinations_goal_target_check check (kind <> 'goal' or target_amount is not null),
  constraint money_destinations_inactive_empty_check check (active or balance = 0)
);
create unique index money_destinations_base_unique
  on public.money_destinations (workspace_id, kind) where kind <> 'goal';

create table public.money_distributions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  request_id uuid not null,
  kind text not null,
  total numeric(14, 2) not null,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid default auth.uid(),
  undone_at timestamptz,
  constraint money_distributions_workspace_id_id_unique unique (workspace_id, id),
  constraint money_distributions_request_unique unique (workspace_id, request_id),
  constraint money_distributions_kind_check check (kind in ('distribution', 'deposit', 'withdrawal')),
  constraint money_distributions_total_check check (total > 0)
);
create index money_distributions_recent_idx
  on public.money_distributions (workspace_id, created_at desc);

-- Movimento de um destino: vem de uma separação ou de uma despesa paga com o que estava separado.
create table public.money_movements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  destination_id uuid not null,
  distribution_id uuid,
  expense_id uuid,
  amount numeric(14, 2) not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint money_movements_destination_fk foreign key (workspace_id, destination_id)
    references public.money_destinations (workspace_id, id) on delete cascade,
  constraint money_movements_distribution_fk foreign key (workspace_id, distribution_id)
    references public.money_distributions (workspace_id, id) on delete cascade,
  constraint money_movements_amount_check check (amount <> 0),
  constraint money_movements_origin_check check ((distribution_id is null) <> (expense_id is null))
);
create index money_movements_destination_idx
  on public.money_movements (workspace_id, destination_id, created_at);
create index money_movements_distribution_idx
  on public.money_movements (workspace_id, distribution_id);
create index money_movements_expense_idx on public.money_movements (expense_id)
  where expense_id is not null;

create table public.debts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  name text not null,
  initial_balance numeric(14, 2) not null,
  balance numeric(14, 2) not null,
  monthly_rate numeric(6, 3) not null default 0,
  installment numeric(14, 2) not null,
  due_day smallint not null,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  constraint debts_workspace_id_id_unique unique (workspace_id, id),
  constraint debts_name_check check (char_length(btrim(name)) between 2 and 120),
  constraint debts_initial_check check (initial_balance > 0),
  constraint debts_balance_check check (balance >= 0),
  constraint debts_rate_check check (monthly_rate between 0 and 100),
  constraint debts_installment_check check (installment > 0),
  constraint debts_due_day_check check (due_day between 1 and 31)
);
create index debts_workspace_idx on public.debts (workspace_id, name);

-- Quanto de cada pagamento foi juros e quanto abateu o saldo; permite voltar atrás ao reabrir.
create table public.debt_payments (
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  expense_id uuid not null,
  debt_id uuid not null,
  paid_on date not null,
  amount numeric(14, 2) not null,
  interest numeric(14, 2) not null,
  principal numeric(14, 2) not null,
  primary key (workspace_id, expense_id),
  constraint debt_payments_debt_fk foreign key (workspace_id, debt_id)
    references public.debts (workspace_id, id) on delete cascade
);
create index debt_payments_debt_idx on public.debt_payments (workspace_id, debt_id, paid_on);

alter table public.expenses
  add column debt_id uuid,
  add constraint expenses_debt_fk foreign key (workspace_id, debt_id)
    references public.debts (workspace_id, id) on delete set null (debt_id);
create index expenses_debt_idx on public.expenses (workspace_id, debt_id) where debt_id is not null;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'financial_plans', 'balance_checks', 'third_party_releases', 'money_destinations',
    'money_distributions', 'money_movements', 'debts', 'debt_payments'
  ] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('alter table public.%I force row level security', v_table);
    execute format('revoke all on table public.%I from public, anon, authenticated', v_table);
    execute format('grant select on table public.%I to authenticated', v_table);
    execute format(
      'create policy %I on public.%I for select to authenticated
       using ((select private.is_active_workspace_owner(workspace_id)))',
      v_table || '_select_owner', v_table
    );
  end loop;
end;
$$;

-- Saldo de destino, separação e movimento só mudam pelas funções abaixo.
grant update (profile, company_spending, personal_spending)
  on table public.financial_plans to authenticated;
grant insert (workspace_id, kind, name, target_amount, target_date, monthly_plan)
  on table public.money_destinations to authenticated;
grant update (name, target_amount, target_date, monthly_plan, active)
  on table public.money_destinations to authenticated;
grant insert (workspace_id, name, initial_balance, balance, monthly_rate, installment, due_day)
  on table public.debts to authenticated;
grant update (name, balance, monthly_rate, installment, due_day)
  on table public.debts to authenticated;
grant delete on table public.debts to authenticated;

create policy financial_plans_update_owner on public.financial_plans for update to authenticated
using ((select private.is_active_workspace_owner(workspace_id)))
with check ((select private.is_active_workspace_owner(workspace_id)));
create policy money_destinations_insert_owner on public.money_destinations
for insert to authenticated
with check ((select private.is_active_workspace_owner(workspace_id)) and kind = 'goal');
create policy money_destinations_update_owner on public.money_destinations
for update to authenticated
using ((select private.is_active_workspace_owner(workspace_id)))
with check ((select private.is_active_workspace_owner(workspace_id)));
create policy debts_insert_owner on public.debts for insert to authenticated
with check ((select private.is_active_workspace_owner(workspace_id)));
create policy debts_update_owner on public.debts for update to authenticated
using ((select private.is_active_workspace_owner(workspace_id)))
with check ((select private.is_active_workspace_owner(workspace_id)));
create policy debts_delete_owner on public.debts for delete to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));

create trigger financial_plans_set_updated_at before update on public.financial_plans
for each row execute function private.set_updated_at();
create trigger financial_plans_set_updated_by before update on public.financial_plans
for each row execute function private.set_operational_updated_by();
create trigger debts_set_updated_at before update on public.debts
for each row execute function private.set_updated_at();
create trigger money_destinations_set_updated_at before update on public.money_destinations
for each row execute function private.set_updated_at();

-- Entradas e saídas de caixa registradas entre duas datas, no fuso do workspace. O total recebido
-- inclui o dinheiro de terceiros, que também cai na conta.
create function private.cash_between(p_workspace_id uuid, p_from date, p_to date)
returns table (received numeric, paid numeric, third_party numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with zone as (
    select
      p_from::timestamp at time zone workspace.timezone as starts_at,
      (p_to + 1)::timestamp at time zone workspace.timezone as ends_at
    from public.workspaces as workspace
    where workspace.id = p_workspace_id
  ), income as (
    select
      coalesce(sum(charge.company_revenue + charge.media_budget + charge.additional_fee), 0) as total,
      coalesce(sum(
        charge.media_budget
        + case when charge.additional_fee_is_revenue then 0 else charge.additional_fee end
      ), 0) as third_party
    from public.charges as charge, zone
    where charge.workspace_id = p_workspace_id
      and charge.status = 'paid'
      and charge.paid_at >= zone.starts_at
      and (p_to is null or charge.paid_at < zone.ends_at)
  ), outcome as (
    select coalesce(sum(private.expense_company_paid_amount(expense)), 0) as total
    from public.expenses as expense, zone
    where expense.workspace_id = p_workspace_id
      and expense.status = 'paid'
      and expense.paid_at >= zone.starts_at
      and (p_to is null or expense.paid_at < zone.ends_at)
  )
  select income.total, outcome.total, income.third_party from income, outcome;
$$;
revoke all on function private.cash_between(uuid, date, date) from public, anon, authenticated;

create function private.financial_position(p_workspace_id uuid)
returns table (
  checked_on date, checked_amount numeric, received numeric, paid numeric, released numeric,
  balance numeric, third_party numeric, separated numeric, available numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with latest as (
    select * from public.balance_checks as item
    where item.workspace_id = p_workspace_id
      and (select private.is_active_workspace_owner(p_workspace_id))
    order by item.created_at desc
    limit 1
  ), flow as (
    select
      latest.checked_on,
      latest.amount,
      cash.received - latest.day_received as received,
      cash.paid - latest.day_paid as paid,
      latest.third_party_amount + cash.third_party - latest.day_third_party as third_party,
      (
        select coalesce(sum(release.amount), 0)
        from public.third_party_releases as release
        where release.workspace_id = p_workspace_id and release.created_at > latest.created_at
      ) as released
    from latest
    cross join lateral private.cash_between(p_workspace_id, latest.checked_on, null) as cash
  ), held as (
    select coalesce(sum(destination.balance), 0) as total
    from public.money_destinations as destination
    where destination.workspace_id = p_workspace_id
  ), totals as (
    select
      flow.*,
      flow.amount + flow.received - flow.paid - flow.released as balance_now,
      greatest(flow.third_party - flow.released, 0) as third_party_now
    from flow
  )
  select
    totals.checked_on, totals.amount, totals.received, totals.paid, totals.released,
    totals.balance_now, totals.third_party_now, held.total,
    totals.balance_now - totals.third_party_now - held.total
  from totals, held;
$$;
revoke all on function private.financial_position(uuid) from public, anon, authenticated;
grant execute on function private.financial_position(uuid) to authenticated;

create function public.financial_position(p_workspace_id uuid)
returns table (
  checked_on date, checked_amount numeric, received numeric, paid numeric, released numeric,
  balance numeric, third_party numeric, separated numeric, available numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.financial_position(p_workspace_id);
$$;
revoke all on function public.financial_position(uuid) from public, anon, authenticated;
grant execute on function public.financial_position(uuid) to authenticated;

-- Trava o plano: toda mudança de saldo de destino passa por aqui, uma de cada vez.
create function private.lock_financial_plan(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
    or not coalesce((select private.is_active_workspace_owner(p_workspace_id)), false) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;
  perform 1 from public.financial_plans as plan
  where plan.workspace_id = p_workspace_id
  for update;
  if not found then
    raise no_data_found using message = 'financial plan required';
  end if;
end;
$$;
revoke all on function private.lock_financial_plan(uuid) from public, anon, authenticated;

create function public.record_balance_check(
  p_workspace_id uuid, p_amount numeric, p_third_party numeric, p_checked_on date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estimated numeric;
  v_day record;
begin
  perform private.lock_financial_plan(p_workspace_id);
  if p_checked_on is null or p_checked_on > current_date + 1 then
    raise check_violation using message = 'balance date cannot be in the future';
  end if;
  select position.balance into v_estimated
  from private.financial_position(p_workspace_id) as position;
  select * into v_day from private.cash_between(p_workspace_id, p_checked_on, p_checked_on);
  insert into public.balance_checks (
    workspace_id, checked_on, amount, third_party_amount, estimated_amount,
    day_received, day_paid, day_third_party
  ) values (
    p_workspace_id, p_checked_on, p_amount, coalesce(p_third_party, 0), v_estimated,
    v_day.received, v_day.paid, v_day.third_party
  );
  return jsonb_build_object('status', 'checked', 'difference', p_amount - v_estimated);
end;
$$;

create function public.start_financial_plan(
  p_workspace_id uuid, p_amount numeric, p_third_party numeric, p_checked_on date,
  p_profile text, p_company_spending numeric default null, p_personal_spending numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
    or not coalesce((select private.is_active_workspace_owner(p_workspace_id)), false) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;
  insert into public.financial_plans (workspace_id, profile, company_spending, personal_spending)
  values (p_workspace_id, p_profile, p_company_spending, p_personal_spending)
  on conflict (workspace_id) do nothing;
  if not found then
    return jsonb_build_object('status', 'exists');
  end if;
  insert into public.money_destinations (workspace_id, kind, name)
  values
    (p_workspace_id, 'bills', 'Contas e dívidas'),
    (p_workspace_id, 'living', 'Gasto mensal'),
    (p_workspace_id, 'reserve', 'Reserva de segurança'),
    (p_workspace_id, 'investment', 'Investimentos');
  perform public.record_balance_check(p_workspace_id, p_amount, p_third_party, p_checked_on);
  return jsonb_build_object('status', 'started');
end;
$$;

create function public.release_third_party_money(
  p_workspace_id uuid, p_request_id uuid, p_amount numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_held numeric;
begin
  perform private.lock_financial_plan(p_workspace_id);
  if exists (
    select 1 from public.third_party_releases as release
    where release.workspace_id = p_workspace_id and release.request_id = p_request_id
  ) then
    return jsonb_build_object('status', 'released', 'repeated', true);
  end if;
  select position.third_party into v_held
  from private.financial_position(p_workspace_id) as position;
  if p_amount is null or p_amount > coalesce(v_held, 0) then
    return jsonb_build_object('status', 'insufficient', 'available', v_held);
  end if;
  insert into public.third_party_releases (workspace_id, request_id, amount)
  values (p_workspace_id, p_request_id, p_amount);
  return jsonb_build_object('status', 'released');
end;
$$;

-- Separa (positivo) ou retira (negativo) dinheiro dos destinos em uma transação. O mesmo
-- `p_request_id` devolve a separação já gravada, sem repetir.
create function public.separate_money(
  p_workspace_id uuid, p_request_id uuid, p_items jsonb, p_total numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_available numeric;
  v_net numeric;
  v_count integer;
  v_valid integer;
  v_added numeric;
  v_removed numeric;
begin
  perform private.lock_financial_plan(p_workspace_id);
  select item.id into v_id from public.money_distributions as item
  where item.workspace_id = p_workspace_id and item.request_id = p_request_id;
  if v_id is not null then
    return jsonb_build_object('status', 'separated', 'distribution_id', v_id, 'repeated', true);
  end if;

  select count(*), count(distinct entry.destination_id) filter (
      where destination.id is not null and entry.amount <> 0
        and entry.amount = round(entry.amount, 2)
    ),
    sum(entry.amount),
    coalesce(sum(entry.amount) filter (where entry.amount > 0), 0),
    coalesce(-sum(entry.amount) filter (where entry.amount < 0), 0)
  into v_count, v_valid, v_net, v_added, v_removed
  from jsonb_to_recordset(p_items) as entry(destination_id uuid, amount numeric)
  left join public.money_destinations as destination
    on destination.id = entry.destination_id
    and destination.workspace_id = p_workspace_id
    and destination.active;
  if v_count = 0 or v_valid <> v_count then
    raise check_violation using message = 'invalid destinations';
  end if;

  select position.available into v_available
  from private.financial_position(p_workspace_id) as position;
  if v_net > 0 and v_net > coalesce(v_available, 0) then
    return jsonb_build_object('status', 'insufficient', 'available', v_available);
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_items) as entry(destination_id uuid, amount numeric)
    join public.money_destinations as destination on destination.id = entry.destination_id
    where destination.balance + entry.amount < 0
  ) then
    return jsonb_build_object('status', 'destination_short');
  end if;

  insert into public.money_distributions (workspace_id, request_id, kind, total)
  values (
    p_workspace_id,
    p_request_id,
    case
      when v_added = 0 then 'withdrawal'
      when p_total is null then 'deposit'
      else 'distribution'
    end,
    greatest(coalesce(p_total, 0), v_added, v_removed)
  )
  returning id into v_id;
  insert into public.money_movements (workspace_id, destination_id, distribution_id, amount)
  select p_workspace_id, entry.destination_id, v_id, entry.amount
  from jsonb_to_recordset(p_items) as entry(destination_id uuid, amount numeric);
  update public.money_destinations as destination
  set balance = destination.balance + entry.amount
  from jsonb_to_recordset(p_items) as entry(destination_id uuid, amount numeric)
  where destination.id = entry.destination_id and destination.workspace_id = p_workspace_id;
  return jsonb_build_object('status', 'separated', 'distribution_id', v_id);
end;
$$;

-- Desfaz enquanto nada posterior mexeu nos mesmos destinos.
create function public.undo_money_distribution(p_distribution_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.money_distributions%rowtype;
  v_net numeric;
  v_available numeric;
begin
  select item.* into v_item from public.money_distributions as item
  where item.id = p_distribution_id
    and (select private.is_active_workspace_owner(item.workspace_id));
  if v_item.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  perform private.lock_financial_plan(v_item.workspace_id);
  select item.* into v_item from public.money_distributions as item
  where item.id = p_distribution_id;
  if v_item.undone_at is not null then
    return jsonb_build_object('status', 'already_undone');
  end if;
  if exists (
    select 1
    from public.money_movements as own
    join public.money_movements as later
      on later.workspace_id = own.workspace_id
      and later.destination_id = own.destination_id
      and later.created_at > v_item.created_at
      and later.distribution_id is distinct from v_item.id
    left join public.money_distributions as origin on origin.id = later.distribution_id
    where own.distribution_id = v_item.id and origin.undone_at is null
  ) then
    return jsonb_build_object('status', 'has_later_movement');
  end if;
  select sum(movement.amount) into v_net from public.money_movements as movement
  where movement.distribution_id = v_item.id;
  select position.available into v_available
  from private.financial_position(v_item.workspace_id) as position;
  if v_net < 0 and -v_net > coalesce(v_available, 0) then
    return jsonb_build_object('status', 'insufficient', 'available', v_available);
  end if;
  -- Destino desativado volta a valer antes de receber de novo.
  update public.money_destinations as destination
  set balance = destination.balance - movement.amount,
    active = destination.active or movement.amount < 0
  from public.money_movements as movement
  where movement.distribution_id = v_item.id and destination.id = movement.destination_id;
  update public.money_distributions set undone_at = clock_timestamp() where id = v_item.id;
  return jsonb_build_object('status', 'undone');
end;
$$;

-- Despesa paga usa primeiro o que estava separado em contas e depois o do gasto mensal. Se ela
-- volta a ficar pendente ou é excluída, o valor volta ao destino. Nunca impede o pagamento.
create function private.apply_expense_to_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.expenses%rowtype;
  v_checked_on date;
  v_zone text;
  v_left numeric;
  v_used numeric;
  v_destination record;
  v_debt public.debts%rowtype;
  v_payment public.debt_payments%rowtype;
  v_paid_on date;
  v_interest numeric;
  v_principal numeric;
begin
  if tg_op = 'UPDATE' and old.status = new.status and old.amount = new.amount
    and old.paid_at is not distinct from new.paid_at
    and old.debt_id is not distinct from new.debt_id
    and private.expense_company_paid_amount(old) = private.expense_company_paid_amount(new) then
    return null;
  end if;

  if tg_op <> 'INSERT' and old.status = 'paid' then
    perform 1 from public.financial_plans as plan
    where plan.workspace_id = old.workspace_id for update;
    update public.money_destinations as destination
    set balance = destination.balance - movement.total, active = true
    from (
      select item.destination_id, sum(item.amount) as total
      from public.money_movements as item where item.expense_id = old.id
      group by item.destination_id
    ) as movement
    where destination.id = movement.destination_id;
    delete from public.money_movements as movement where movement.expense_id = old.id;

    delete from public.debt_payments as payment
    where payment.workspace_id = old.workspace_id and payment.expense_id = old.id
    returning * into v_payment;
    if found then
      update public.debts as debt set balance = greatest(debt.balance + v_payment.principal, 0)
      where debt.id = v_payment.debt_id;
    end if;
  end if;

  if tg_op = 'DELETE' then return null; end if;
  if new.status <> 'paid' then return null; end if;
  v_row := new;
  select workspace.timezone into v_zone from public.workspaces as workspace
  where workspace.id = v_row.workspace_id;
  v_paid_on := (v_row.paid_at at time zone v_zone)::date;

  perform 1 from public.financial_plans as plan
  where plan.workspace_id = v_row.workspace_id for update;
  if found then
    select item.checked_on into v_checked_on from public.balance_checks as item
    where item.workspace_id = v_row.workspace_id order by item.created_at desc limit 1;
    v_left := private.expense_company_paid_amount(v_row);
    -- Pagamento anterior à última conferência já estava fora do saldo informado.
    if v_paid_on >= v_checked_on then
      for v_destination in
        select destination.id, destination.balance from public.money_destinations as destination
        where destination.workspace_id = v_row.workspace_id
          and destination.kind in ('bills', 'living') and destination.balance > 0
        order by destination.kind
      loop
        v_used := least(v_left, v_destination.balance);
        exit when v_used <= 0;
        update public.money_destinations as destination
        set balance = destination.balance - v_used where destination.id = v_destination.id;
        insert into public.money_movements (workspace_id, destination_id, expense_id, amount)
        values (v_row.workspace_id, v_destination.id, v_row.id, -v_used);
        v_left := v_left - v_used;
      end loop;
    end if;
  end if;

  if v_row.debt_id is not null then
    select debt.* into v_debt from public.debts as debt
    where debt.id = v_row.debt_id and debt.workspace_id = v_row.workspace_id for update;
    if v_debt.balance > 0 then
      -- Os juros do mês entram uma vez; pagamento extra no mesmo mês abate tudo do saldo.
      v_interest := case when exists (
        select 1 from public.debt_payments as payment
        where payment.workspace_id = v_row.workspace_id and payment.debt_id = v_debt.id
          and date_trunc('month', payment.paid_on) = date_trunc('month', v_paid_on)
      ) then 0 else round(v_debt.balance * v_debt.monthly_rate / 100, 2) end;
      v_principal := least(v_row.amount - v_interest, v_debt.balance);
      insert into public.debt_payments (
        workspace_id, expense_id, debt_id, paid_on, amount, interest, principal
      ) values (
        v_row.workspace_id, v_row.id, v_debt.id, v_paid_on, v_row.amount, v_interest, v_principal
      );
      update public.debts as debt set balance = debt.balance - v_principal where debt.id = v_debt.id;
    end if;
  end if;
  return null;
end;
$$;
revoke all on function private.apply_expense_to_plan() from public, anon, authenticated;
create trigger expenses_apply_to_plan after insert or update or delete on public.expenses
for each row execute function private.apply_expense_to_plan();

-- A próxima parcela herda a dívida da série enquanto houver saldo devedor.
create function private.inherit_expense_debt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.recurrence_group_id is not null and new.debt_id is null
    and coalesce(new.recurrence_sequence, 1) > 1 then
    select expense.debt_id into new.debt_id
    from public.expenses as expense
    join public.debts as debt on debt.id = expense.debt_id and debt.balance > 0
    where expense.workspace_id = new.workspace_id
      and expense.recurrence_group_id = new.recurrence_group_id
    order by expense.recurrence_sequence desc
    limit 1;
  end if;
  return new;
end;
$$;
revoke all on function private.inherit_expense_debt() from public, anon, authenticated;
create trigger expenses_inherit_debt before insert on public.expenses
for each row execute function private.inherit_expense_debt();

-- Parcela mensal ou pagamento extra: uma despesa pendente ligada à dívida, paga em Despesas.
create function public.create_debt_expense(
  p_debt_id uuid, p_amount numeric, p_due_date date, p_recurring boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_debt public.debts%rowtype;
  v_id uuid;
  v_group uuid := case when p_recurring then gen_random_uuid() end;
begin
  select debt.* into v_debt from public.debts as debt
  where debt.id = p_debt_id and (select private.is_active_workspace_owner(debt.workspace_id))
  for update;
  if v_debt.id is null or (select auth.uid()) is null then
    raise insufficient_privilege using message = 'workspace debt required';
  end if;
  if p_recurring and exists (
    select 1 from public.expenses as expense
    where expense.workspace_id = v_debt.workspace_id and expense.debt_id = v_debt.id
      and expense.status = 'pending' and expense.recurrence_active
  ) then
    return jsonb_build_object('status', 'exists');
  end if;
  insert into public.expenses (
    workspace_id, description, category, amount, due_date, status, expense_type, debt_id,
    recurrence_group_id, recurrence_frequency, recurrence_sequence, recurrence_active
  ) values (
    v_debt.workspace_id,
    left(case when p_recurring then 'Parcela: ' else 'Pagamento extra: ' end || v_debt.name, 200),
    'other', p_amount, p_due_date, 'pending',
    case when p_recurring then 'fixed' else 'variable' end, v_debt.id,
    v_group, case when p_recurring then 'monthly' end, case when p_recurring then 1 end,
    coalesce(p_recurring, false)
  ) returning id into v_id;
  return jsonb_build_object('status', 'created', 'expense_id', v_id);
end;
$$;

do $$
declare
  v_function text;
begin
  foreach v_function in array array[
    'public.record_balance_check(uuid, numeric, numeric, date)',
    'public.start_financial_plan(uuid, numeric, numeric, date, text, numeric, numeric)',
    'public.release_third_party_money(uuid, uuid, numeric)',
    'public.separate_money(uuid, uuid, jsonb, numeric)',
    'public.undo_money_distribution(uuid)',
    'public.create_debt_expense(uuid, numeric, date, boolean)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to authenticated', v_function);
  end loop;
end;
$$;

create or replace function private.reset_planning_records(p_workspace_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.expense_suggestion_dismissals where workspace_id = p_workspace_id;
  delete from public.own_product_skips where workspace_id = p_workspace_id;
  delete from public.own_products where workspace_id = p_workspace_id;
  delete from public.debts where workspace_id = p_workspace_id;
  delete from public.money_distributions where workspace_id = p_workspace_id;
  delete from public.money_destinations where workspace_id = p_workspace_id;
  delete from public.third_party_releases where workspace_id = p_workspace_id;
  delete from public.balance_checks where workspace_id = p_workspace_id;
  delete from public.financial_plans where workspace_id = p_workspace_id;
$$;

comment on table public.money_destinations is
  'Destinos do dinheiro separado (ADR-0044). O saldo só muda pelas funções do planejamento.';
comment on column public.expenses.debt_id is
  'Dívida abatida quando a despesa é paga (ADR-0044).';
