-- ADR-0036: natureza da despesa (empresa, pessoal ou repasse de terceiro) e pagamento automático.
-- Compatível com o app já publicado: colunas com padrão e parâmetros novos opcionais.

alter table public.expenses
  add column expense_scope text not null default 'company',
  add column reimbursed_by text,
  add column auto_pay boolean not null default false;

alter table public.expenses
  add constraint expenses_scope_check
    check (expense_scope in ('company', 'personal', 'third_party')),
  add constraint expenses_reimbursed_by_check
    check (
      (expense_scope = 'third_party') = (reimbursed_by is not null)
      and (reimbursed_by is null or char_length(btrim(reimbursed_by)) between 2 and 120)
    );

comment on column public.expenses.expense_scope is
  'De quem é o custo: só company entra nos totais da empresa (ADR-0036).';
comment on column public.expenses.reimbursed_by is
  'Quem reembolsa um repasse de terceiro; obrigatório só nele.';
comment on column public.expenses.auto_pay is
  'Despesa no débito automático: o agendador diário dá a baixa no vencimento (ADR-0036).';

grant insert (expense_scope, reimbursed_by, auto_pay) on table public.expenses to authenticated;
grant update (expense_scope, reimbursed_by, auto_pay) on table public.expenses to authenticated;

create index expenses_auto_pay_due_idx
  on public.expenses (due_date)
  where auto_pay and status = 'pending';

-- A ocorrência seguinte de uma série herda os três campos da anterior, seja qual for o caminho
-- que a cria (baixa manual, baixa automática ou criação de despesa já paga).
create function private.inherit_expense_series_traits()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_previous public.expenses%rowtype;
begin
  select expense.*
  into v_previous
  from public.expenses as expense
  where expense.workspace_id = new.workspace_id
    and expense.recurrence_group_id = new.recurrence_group_id
    and expense.recurrence_sequence < new.recurrence_sequence
  order by expense.recurrence_sequence desc
  limit 1;

  if v_previous.id is not null then
    new.expense_scope := v_previous.expense_scope;
    new.reimbursed_by := v_previous.reimbursed_by;
    new.auto_pay := v_previous.auto_pay;
  end if;

  return new;
end;
$$;

revoke all on function private.inherit_expense_series_traits()
  from public, anon, authenticated, service_role;

create trigger expenses_inherit_series_traits
before insert on public.expenses
for each row when (new.recurrence_sequence > 1)
execute function private.inherit_expense_series_traits();

-- A baixa em si, sem autorização: só é chamada pelas duas funções abaixo, que já decidiram
-- quem pode. Assim a baixa manual e a automática agendam a série do mesmo jeito.
create function private.settle_pending_expense(
  v_expense public.expenses,
  p_paid_on date,
  p_payment_method text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_next_due_date date;
  v_next_id uuid;
  v_scheduled boolean := false;
begin
  update public.expenses
  set
    status = 'paid',
    paid_at = coalesce((p_paid_on + time '12:00') at time zone 'UTC', statement_timestamp()),
    payment_method = nullif(btrim(coalesce(p_payment_method, '')), '')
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
        recurrence_active,
        created_by,
        updated_by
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
        true,
        coalesce((select auth.uid()), v_expense.created_by),
        coalesce((select auth.uid()), v_expense.created_by)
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

revoke all on function private.settle_pending_expense(public.expenses, date, text)
  from public, anon, authenticated, service_role;

create or replace function public.settle_expense_and_schedule_next(
  p_expense_id uuid,
  p_paid_on date default null,
  p_payment_method text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_expense public.expenses%rowtype;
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

  if p_payment_method is not null
    and char_length(btrim(p_payment_method)) not between 2 and 80 then
    raise check_violation using message = 'payment method must have 2 to 80 characters';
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

  return private.settle_pending_expense(v_expense, p_paid_on, p_payment_method);
end;
$fn$;

-- Chamada pelo agendador diário com a chave secreta. O vencimento é comparado com o dia civil do
-- workspace e vira a data do pagamento. Cada execução dá baixa no que já venceu; a ocorrência
-- criada agora, se também estiver atrasada, fica para a execução seguinte.
create function public.settle_due_auto_expenses()
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_expense public.expenses%rowtype;
  v_count integer := 0;
begin
  for v_expense in
    select expense.*
    from public.expenses as expense
    join public.workspaces as workspace on workspace.id = expense.workspace_id
    where expense.auto_pay
      and expense.status = 'pending'
      and workspace.status = 'active'
      and expense.due_date <= (statement_timestamp() at time zone workspace.timezone)::date
      and exists (
        select 1
        from public.workspace_members as member
        join public.profiles as profile on profile.id = member.user_id
        where member.workspace_id = expense.workspace_id
          and member.role = 'owner'
          and member.status = 'active'
          and profile.account_status = 'active'
      )
    order by expense.due_date, expense.id
    for update of expense skip locked
  loop
    -- Um registro com problema não pode travar a baixa de todos os outros.
    begin
      perform private.settle_pending_expense(v_expense, v_expense.due_date, 'Débito automático');

      -- Sem usuário na sessão o gatilho de histórico não registra nada: a baixa automática precisa
      -- aparecer no Histórico mesmo assim.
      insert into public.activity_events (
        workspace_id, client_id, entity_type, entity_id, action, summary
      ) values (
        v_expense.workspace_id,
        v_expense.client_id,
        'expense',
        v_expense.id,
        'expense.auto_paid',
        left('Despesa ' || v_expense.description || ' paga automaticamente', 240)
      );

      v_count := v_count + 1;
    exception when others then
      raise warning 'automatic settlement failed for expense %: %', v_expense.id, sqlstate;
    end;
  end loop;

  return v_count;
end;
$fn$;

revoke all on function public.settle_due_auto_expenses() from public, anon, authenticated;
grant execute on function public.settle_due_auto_expenses() to service_role;

comment on function public.settle_due_auto_expenses() is
  'Dá baixa nas despesas em débito automático já vencidas; chamada pelo agendador diário.';

drop function public.create_expense_with_recurrence(
  text, text, numeric, date, text, text, uuid, text, boolean, uuid
);

create function public.create_expense_with_recurrence(
  p_description text,
  p_category text,
  p_amount numeric,
  p_due_date date,
  p_expense_type text,
  p_status text,
  p_client_id uuid default null,
  p_notes text default null,
  p_enable_recurrence boolean default false,
  p_client_entity_id uuid default null,
  p_expense_scope text default 'company',
  p_reimbursed_by text default null,
  p_auto_pay boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_workspace_id uuid;
  v_group_id uuid;
  v_expense_id uuid;
  v_next_id uuid;
  v_next_due_date date;
  v_paid_at timestamptz;
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_type text := nullif(btrim(coalesce(p_expense_type, '')), '');
  v_enable boolean := coalesce(p_enable_recurrence, false);
  v_entity_id uuid := p_client_entity_id;
begin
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
  order by member.created_at
  limit 1;

  if v_user_id is null or v_workspace_id is null
    or not (select private.is_active_workspace_owner(v_workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if v_status is null or v_status not in ('pending', 'paid') then
    raise check_violation using message = 'expense status must be pending or paid';
  end if;

  if v_type is null or v_type not in ('fixed', 'variable') then
    raise check_violation using message = 'expense type must be fixed or variable';
  end if;

  if v_enable and v_type is distinct from 'fixed' then
    raise check_violation using message = 'only fixed expenses can recur';
  end if;

  if v_entity_id is not null and p_client_id is null then
    raise check_violation using message = 'client entity requires client';
  end if;

  if p_client_id is not null and not exists (
    select 1
    from public.clients as client
    where client.id = p_client_id
      and client.workspace_id = v_workspace_id
  ) then
    raise foreign_key_violation using message = 'client is not available in workspace';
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

  if v_status = 'paid' then
    v_paid_at := (p_due_date::text || ' 12:00:00+00')::timestamptz;
  else
    v_paid_at := null;
  end if;

  if v_enable then
    v_group_id := gen_random_uuid();
  end if;

  insert into public.expenses (
    workspace_id,
    client_id,
    client_entity_id,
    description,
    category,
    amount,
    due_date,
    status,
    paid_at,
    expense_type,
    notes,
    recurrence_group_id,
    recurrence_frequency,
    recurrence_sequence,
    recurrence_active,
    expense_scope,
    reimbursed_by,
    auto_pay
  ) values (
    v_workspace_id,
    p_client_id,
    v_entity_id,
    btrim(p_description),
    p_category,
    p_amount,
    p_due_date,
    v_status,
    v_paid_at,
    v_type,
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_group_id,
    case when v_enable then 'monthly' else null end,
    case when v_enable then 1 else null end,
    v_enable,
    coalesce(p_expense_scope, 'company'),
    nullif(btrim(coalesce(p_reimbursed_by, '')), ''),
    coalesce(p_auto_pay, false)
  )
  returning id into v_expense_id;

  if v_enable and v_status = 'paid' then
    v_next_due_date := private.add_months_clamped(p_due_date, 1);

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
      v_workspace_id,
      p_client_id,
      v_entity_id,
      btrim(p_description),
      p_category,
      p_amount,
      v_next_due_date,
      'pending',
      v_type,
      nullif(btrim(coalesce(p_notes, '')), ''),
      v_group_id,
      'monthly',
      2,
      true
    )
    on conflict (workspace_id, recurrence_group_id, due_date)
      where recurrence_group_id is not null
    do nothing
    returning id into v_next_id;

    if v_next_id is null then
      select expense.id
      into v_next_id
      from public.expenses as expense
      where expense.workspace_id = v_workspace_id
        and expense.recurrence_group_id = v_group_id
        and expense.due_date = v_next_due_date;
    end if;
  end if;

  return jsonb_build_object(
    'status', 'created',
    'expense_id', v_expense_id,
    'recurrence_group_id', to_jsonb(v_group_id),
    'next_due_date', to_jsonb(v_next_due_date),
    'next_expense_id', to_jsonb(v_next_id)
  );
end;
$$;

revoke all on function public.create_expense_with_recurrence(
  text, text, numeric, date, text, text, uuid, text, boolean, uuid, text, text, boolean
) from public, anon, authenticated;
grant execute on function public.create_expense_with_recurrence(
  text, text, numeric, date, text, text, uuid, text, boolean, uuid, text, text, boolean
) to authenticated;

-- Resultado gerencial, gráfico e cartões somam só o custo da empresa. Os contadores de contas
-- vencidas e a vencer seguem contando tudo: o prazo existe de quem quer que seja o custo.
create or replace function public.dashboard_financial_summary(
  p_workspace_id uuid,
  p_start date,
  p_end date,
  p_due_end date,
  p_today date,
  p_next_week date,
  p_next_month date
)
returns table (
  own_received numeric,
  own_pending numeric,
  media_period numeric,
  expenses_paid numeric,
  overdue_charges bigint,
  due_soon_charges bigint,
  overdue_expenses bigint,
  due_soon_expenses bigint,
  expired_domains bigint,
  upcoming_domains bigint,
  active_clients bigint,
  active_client_entities bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce((
      select sum(charge.company_revenue + case when charge.additional_fee_is_revenue then charge.additional_fee else 0 end)
      from public.charges as charge
      where charge.workspace_id = p_workspace_id
        and charge.status = 'paid'
        and charge.paid_at >= (p_start::timestamp at time zone (
          select workspace.timezone from public.workspaces as workspace where workspace.id = p_workspace_id
        ))
        and charge.paid_at < ((p_end + 1)::timestamp at time zone (
          select workspace.timezone from public.workspaces as workspace where workspace.id = p_workspace_id
        ))
    ), 0),
    coalesce((
      select sum(charge.company_revenue + case when charge.additional_fee_is_revenue then charge.additional_fee else 0 end)
      from public.charges as charge
      where charge.workspace_id = p_workspace_id
        and charge.status = 'pending'
        and charge.due_date between p_start and p_due_end
    ), 0),
    coalesce((
      select sum(charge.media_budget + case when charge.additional_fee_is_revenue then 0 else charge.additional_fee end)
      from public.charges as charge
      where charge.workspace_id = p_workspace_id
        and charge.status <> 'cancelled'
        and charge.due_date between p_start and p_due_end
    ), 0),
    coalesce((
      select sum(expense.amount)
      from public.expenses as expense
      where expense.workspace_id = p_workspace_id
        and expense.status = 'paid'
        and expense.expense_scope = 'company'
        and expense.paid_at >= (p_start::timestamp at time zone (
          select workspace.timezone from public.workspaces as workspace where workspace.id = p_workspace_id
        ))
        and expense.paid_at < ((p_end + 1)::timestamp at time zone (
          select workspace.timezone from public.workspaces as workspace where workspace.id = p_workspace_id
        ))
    ), 0),
    (select count(*) from public.charges as charge
      where charge.workspace_id = p_workspace_id and charge.status = 'pending'
      and charge.gross_total > 0 and charge.due_date < p_today
      and not exists (
        select 1 from public.client_services as service
        where service.id = charge.client_service_id and service.status = 'paused'
      )),
    (select count(*) from public.charges as charge
      where charge.workspace_id = p_workspace_id and charge.status = 'pending'
      and charge.gross_total > 0 and charge.due_date between p_today and p_next_week
      and not exists (
        select 1 from public.client_services as service
        where service.id = charge.client_service_id and service.status = 'paused'
      )),
    (select count(*) from public.expenses where workspace_id = p_workspace_id and status = 'pending' and due_date < p_today),
    (select count(*) from public.expenses where workspace_id = p_workspace_id and status = 'pending' and due_date between p_today and p_next_week),
    (select count(*) from public.domains where workspace_id = p_workspace_id and status = 'active' and expires_on < p_today),
    (select count(*) from public.domains where workspace_id = p_workspace_id and status = 'active' and expires_on between p_today and p_next_month),
    (select count(*) from public.clients where workspace_id = p_workspace_id and commercial_status = 'active' and archived_at is null),
    (select count(*) from public.client_entities
      where workspace_id = p_workspace_id and status = 'active' and archived_at is null)
  where (select private.is_active_workspace_owner(p_workspace_id));
$$;
