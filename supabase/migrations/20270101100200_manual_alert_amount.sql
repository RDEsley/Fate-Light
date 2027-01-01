-- Valor opcional do lembrete. Antes ele era digitado no texto ("R$ 1.609.60"). É só informativo:
-- não entra em caixa, resultado nem previsão. Textos antigos não são convertidos.

alter table public.manual_alerts
  add column amount numeric(15, 2),
  add constraint manual_alerts_amount_check check (amount is null or amount > 0);

grant insert (amount) on table public.manual_alerts to authenticated;
grant update (amount) on table public.manual_alerts to authenticated;

comment on column public.manual_alerts.amount is
  'Valor de referência do lembrete; não é lançamento financeiro.';

-- A próxima ocorrência de um lembrete que se repete herda o valor.
create or replace function public.resolve_manual_alert(
  p_alert_id uuid,
  p_next_due_on date default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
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
    workspace_id, client_id, title, notes, amount, due_on, severity, recurrence,
    recurrence_anchor_on
  ) values (
    v_alert.workspace_id, v_alert.client_id, v_alert.title, v_alert.notes, v_alert.amount,
    p_next_due_on, v_alert.severity, v_alert.recurrence, v_alert.recurrence_anchor_on
  );

  return 'repeated';
end;
$function$;
