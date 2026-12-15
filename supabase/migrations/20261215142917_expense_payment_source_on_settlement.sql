-- De onde saiu o dinheiro de uma despesa (ADR-0041). Até aqui a resposta era só "da conta da
-- empresa ou não" (`paid_by_company`, ADR-0037), escolhida no cadastro e válida para a série.
-- Agora a baixa também responde, e o pagamento pode ser dividido: parte da conta da empresa e o
-- resto por fora, com a origem (dinheiro pessoal, empréstimo ou outra pessoa) e quem pagou.
--
-- - Pagamento inteiro da empresa ou inteiro por fora: continua em `paid_by_company`, que a
--   ocorrência seguinte herda (pagar por fora uma vez vira o padrão da série até trocar).
-- - Pagamento dividido: `company_paid_amount` guarda a parte da empresa (maior que zero e menor
--   que o valor). Vale só para esta ocorrência; a seguinte nasce sem divisão.
-- - `outside_source` e `outside_payer` dizem de onde veio a parte de fora.
--
-- O que conta no resultado é `private.expense_company_paid_amount`: a parte dividida quando
-- existe, senão o valor inteiro ou zero pela marca. O painel e o extrato usam a mesma regra.
--
-- Compatível com o app publicado: os parâmetros novos têm padrão nulo e nulo mantém o que a
-- despesa já dizia.
--
-- Reversão:
--   recriar settle_expense_and_schedule_next(uuid, date, text) e dashboard_financial_summary
--   como em 20261207135422 e 20261209175638; depois
--   drop function private.expense_company_paid_amount(public.expenses);
--   alter table public.expenses drop column company_paid_amount, drop column outside_source,
--     drop column outside_payer;

alter table public.expenses
  add column company_paid_amount numeric(12, 2),
  add column outside_source text,
  add column outside_payer text;

alter table public.expenses
  add constraint expenses_company_paid_amount_check
    check (company_paid_amount is null or (company_paid_amount > 0 and company_paid_amount < amount)),
  add constraint expenses_outside_source_check
    check (outside_source is null or outside_source in ('personal', 'loan', 'third_party')),
  add constraint expenses_outside_payer_check
    check (outside_payer is null or char_length(btrim(outside_payer)) between 2 and 120),
  add constraint expenses_split_requires_source_check
    check (company_paid_amount is null or outside_source is not null);

comment on column public.expenses.company_paid_amount is
  'Pagamento dividido: parte que saiu da conta da empresa; o resto saiu por fora (ADR-0041).';
comment on column public.expenses.outside_source is
  'Origem do que foi pago por fora: personal (dinheiro próprio), loan (empréstimo) ou third_party.';
comment on column public.expenses.outside_payer is
  'Quem emprestou ou pagou por fora, quando não foi o próprio dono.';

-- Só o RPC de baixa grava; o app lê.
grant select (company_paid_amount, outside_source, outside_payer)
  on table public.expenses to authenticated;

create or replace function private.expense_company_paid_amount(p_expense public.expenses)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_expense.company_paid_amount,
    case when p_expense.paid_by_company then p_expense.amount else 0 end
  );
$$;

revoke all on function private.expense_company_paid_amount(public.expenses) from public, anon;
grant execute on function private.expense_company_paid_amount(public.expenses) to authenticated;

drop function public.settle_expense_and_schedule_next(uuid, date, text);

create function public.settle_expense_and_schedule_next(
  p_expense_id uuid,
  p_paid_on date default null,
  p_payment_method text default null,
  p_paid_by_company boolean default null,
  p_company_amount numeric default null,
  p_outside_source text default null,
  p_outside_payer text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_expense public.expenses%rowtype;
  v_payer text := nullif(btrim(coalesce(p_outside_payer, '')), '');
  v_split boolean := p_company_amount is not null;
  v_outside boolean;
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

  v_outside := v_split or p_paid_by_company is false;

  if v_split and not (p_company_amount > 0 and p_company_amount < v_expense.amount) then
    raise check_violation using message = 'company amount must be between zero and the expense amount';
  end if;

  if v_outside and (p_outside_source is null
    or p_outside_source not in ('personal', 'loan', 'third_party')) then
    raise check_violation using message = 'outside payment needs a source';
  end if;

  if v_outside and p_outside_source in ('loan', 'third_party') and v_payer is null then
    raise check_violation using message = 'loan or third party payment needs who paid';
  end if;

  -- Antes da baixa e na mesma transação: a ocorrência seguinte, criada logo abaixo, herda a
  -- marca já trocada. A divisão não é herdada: a próxima nasce inteira, pela marca da série.
  if v_split or p_paid_by_company is not null then
    update public.expenses
    set
      paid_by_company = case when v_split then true else p_paid_by_company end,
      company_paid_amount = case when v_split then round(p_company_amount, 2) end,
      outside_source = case when v_outside then p_outside_source end,
      outside_payer = case when v_outside and p_outside_source <> 'personal' then v_payer end
    where id = v_expense.id
      and workspace_id = v_expense.workspace_id
    returning * into v_expense;
  end if;

  return private.settle_pending_expense(v_expense, p_paid_on, p_payment_method);
end;
$fn$;

revoke all on function public.settle_expense_and_schedule_next(
  uuid, date, text, boolean, numeric, text, text
) from public, anon, authenticated;
grant execute on function public.settle_expense_and_schedule_next(
  uuid, date, text, boolean, numeric, text, text
) to authenticated;

-- Despesas pagas do painel: a parte que saiu da conta da empresa, com a divisão.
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
      select sum(private.expense_company_paid_amount(expense))
      from public.expenses as expense
      where expense.workspace_id = p_workspace_id
        and expense.status = 'paid'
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
