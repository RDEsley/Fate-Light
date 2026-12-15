-- Pagamento dividido não muda mais a marca da série (ADR-0041). A versão anterior gravava
-- `paid_by_company = true` em toda divisão, e a ocorrência seguinte herdava: uma série paga por
-- fora passava a contar inteira como despesa da empresa sem a pessoa escolher. A parte da
-- empresa já vem de `company_paid_amount`, então a marca pode ficar como estava.
--
-- Reversão: recriar a função como em 20261215152729.

create or replace function public.settle_expense_and_schedule_next(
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
  -- marca já trocada. A divisão não é herdada nem muda a marca: a próxima nasce inteira, pela
  -- marca que a série já tinha.
  if v_split or p_paid_by_company is not null then
    update public.expenses
    set
      paid_by_company = case when v_split then v_expense.paid_by_company else p_paid_by_company end,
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

