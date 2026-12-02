-- ADR-0029: um lembrete que na verdade é uma conta a pagar vira despesa.
--
-- A despesa nasce pelo mesmo caminho do cadastro comum (create_expense_with_recurrence: mesmas
-- regras de workspace, cliente, empresa e recorrência mensal) e o lembrete sai na mesma
-- transação. Assim não sobram os dois, não some nenhum e um segundo envio não duplica.
-- Lembrete criado pelo assistente para uma cobrança (charge_id) não é conta a pagar e é recusado.

create function public.convert_manual_alert_to_expense(
  p_alert_id uuid,
  p_description text,
  p_category text,
  p_amount numeric,
  p_due_date date,
  p_expense_type text,
  p_status text,
  p_client_id uuid default null,
  p_notes text default null,
  p_enable_recurrence boolean default false,
  p_client_entity_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alert public.manual_alerts%rowtype;
  v_result jsonb;
  v_expense_workspace uuid;
begin
  select alert.*
  into v_alert
  from public.manual_alerts as alert
  where alert.id = p_alert_id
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
$$;

revoke all on function public.convert_manual_alert_to_expense(
  uuid, text, text, numeric, date, text, text, uuid, text, boolean, uuid
) from public, anon;
grant execute on function public.convert_manual_alert_to_expense(
  uuid, text, text, numeric, date, text, text, uuid, text, boolean, uuid
) to authenticated;
