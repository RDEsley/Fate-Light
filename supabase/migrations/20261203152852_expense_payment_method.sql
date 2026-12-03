-- Forma de pagamento da despesa, registrada na baixa como já acontece com a cobrança.
-- Compatível com o app já publicado: a coluna é opcional e o novo parâmetro da baixa tem
-- padrão nulo, então a chamada antiga (id e data) continua valendo.

alter table public.expenses
  add column payment_method text;

alter table public.expenses
  add constraint expenses_payment_method_check
  check (payment_method is null or char_length(btrim(payment_method)) between 2 and 80);

comment on column public.expenses.payment_method is
  'Forma de pagamento informada na baixa; nula enquanto pendente. Só a baixa a grava: não há grant de insert nem de update para o cliente.';

drop function public.settle_expense_and_schedule_next(uuid, date);

create function public.settle_expense_and_schedule_next(
  p_expense_id uuid,
  p_paid_on date default null,
  p_payment_method text default null
)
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

revoke all on function public.settle_expense_and_schedule_next(uuid, date, text)
  from public, anon, authenticated;
grant execute on function public.settle_expense_and_schedule_next(uuid, date, text)
  to authenticated;

comment on function public.settle_expense_and_schedule_next(uuid, date, text) is
  'Marca despesa pendente como paga (na data informada ou agora, com a forma de pagamento opcional) e agenda a próxima mensal se a série estiver ativa; já paga retorna already_settled sem reagendar.';
