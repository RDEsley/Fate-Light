-- Edição completa de uma despesa a pagar. A recorrência não tem grant de escrita direta (só as
-- funções da série gravam), e por isso mudar a frequência exigia encerrar a série e criar outra
-- despesa. Aqui dados, cliente e recorrência mudam na mesma transação.
--
-- A mudança vale da ocorrência pendente em diante: as já pagas não são reescritas. A série e o dia
-- de vencimento (ADR-0027) continuam os mesmos, então não nasce uma segunda pendente.

create function public.update_pending_expense(
  p_expense_id uuid,
  p_description text,
  p_category text,
  p_amount numeric,
  p_due_date date,
  p_expense_scope text,
  p_paid_by_company boolean,
  p_auto_pay boolean,
  p_reimbursed_by text default null,
  p_notes text default null,
  p_client_id uuid default null,
  p_client_entity_id uuid default null,
  p_keep_entity boolean default false,
  p_recurrence_frequency text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_expense public.expenses%rowtype;
  v_group_id uuid;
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

  if v_expense.status is distinct from 'pending' then
    return jsonb_build_object('status', 'not_pending');
  end if;

  v_group_id := v_expense.recurrence_group_id;

  if p_recurrence_frequency is null then
    -- Desligar encerra a série inteira, como "Encerrar repetição".
    if v_group_id is not null then
      update public.expenses
      set recurrence_active = false
      where workspace_id = v_expense.workspace_id
        and recurrence_group_id = v_group_id
        and recurrence_active;
    end if;
  else
    v_group_id := coalesce(v_group_id, gen_random_uuid());
  end if;

  update public.expenses
  set
    description = p_description,
    category = p_category,
    amount = p_amount,
    due_date = p_due_date,
    expense_scope = p_expense_scope,
    paid_by_company = p_paid_by_company,
    auto_pay = p_auto_pay,
    reimbursed_by = p_reimbursed_by,
    notes = p_notes,
    client_id = p_client_id,
    client_entity_id = case
      -- Empresa arquivada não aparece no formulário: sem troca de cliente, ela fica como está.
      when p_keep_entity and p_client_id is not distinct from v_expense.client_id
        then v_expense.client_entity_id
      else p_client_entity_id
    end,
    expense_type = case when p_recurrence_frequency is null then expense_type else 'fixed' end,
    recurrence_group_id = v_group_id,
    recurrence_frequency = coalesce(p_recurrence_frequency, v_expense.recurrence_frequency),
    recurrence_sequence = case
      when v_group_id is null then null
      else coalesce(v_expense.recurrence_sequence, 1)
    end,
    recurrence_active = p_recurrence_frequency is not null
  where id = v_expense.id
    and workspace_id = v_expense.workspace_id;

  return jsonb_build_object(
    'status', 'updated',
    'expense_id', v_expense.id,
    'previous_client_id', to_jsonb(v_expense.client_id)
  );
end;
$fn$;

revoke all on function public.update_pending_expense(
  uuid, text, text, numeric, date, text, boolean, boolean, text, text, uuid, uuid, boolean, text
) from public, anon, authenticated;
grant execute on function public.update_pending_expense(
  uuid, text, text, numeric, date, text, boolean, boolean, text, text, uuid, uuid, boolean, text
) to authenticated;

comment on function public.update_pending_expense(
  uuid, text, text, numeric, date, text, boolean, boolean, text, text, uuid, uuid, boolean, text
) is
  'Edita uma despesa a pagar, inclusive cliente e recorrência, sem reescrever as ocorrências pagas.';
