-- Resolver um lembrete que se repete fechava o atual e criava o próximo em duas gravações: se a
-- segunda falhasse, a série terminava sem ninguém pedir. As duas passam a acontecer juntas.
-- A data da próxima ocorrência continua calculada pelo app (nextAlertDate), que conhece as regras
-- de repetição; o banco confere que ela vem depois do vencimento atual.

create function public.resolve_manual_alert(p_alert_id uuid, p_next_due_on date default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alert public.manual_alerts%rowtype;
begin
  select alert.*
  into v_alert
  from public.manual_alerts as alert
  where alert.id = p_alert_id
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
$$;

revoke all on function public.resolve_manual_alert(uuid, date) from public, anon;
grant execute on function public.resolve_manual_alert(uuid, date) to authenticated;
