-- O lembrete que se repete passa a guardar a data que define a série. Sem ela, a próxima
-- ocorrência era contada a partir do último vencimento: "todo dia 31" virava "todo dia 28"
-- depois de fevereiro, e adiar um lembrete deslocava as ocorrências seguintes.

alter table public.manual_alerts add column recurrence_anchor_on date;

-- Nos lembretes existentes a série começa no vencimento atual. Os gatilhos ficam desligados
-- só aqui: preencher a coluna não é uma edição feita por alguém.
alter table public.manual_alerts disable trigger user;
update public.manual_alerts set recurrence_anchor_on = due_on;
alter table public.manual_alerts enable trigger user;

alter table public.manual_alerts alter column recurrence_anchor_on set not null;

-- Criar sem informar a âncora (tela, assistente, versão anterior do app) inicia uma série nova.
create function private.set_manual_alert_recurrence_anchor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.recurrence_anchor_on := coalesce(new.recurrence_anchor_on, new.due_on);
  return new;
end;
$$;

revoke all on function private.set_manual_alert_recurrence_anchor()
  from public, anon, authenticated, service_role;

create trigger manual_alerts_set_recurrence_anchor
before insert on public.manual_alerts
for each row execute function private.set_manual_alert_recurrence_anchor();

grant insert (recurrence_anchor_on), update (recurrence_anchor_on)
  on table public.manual_alerts to authenticated;

comment on column public.manual_alerts.recurrence_anchor_on is
  'Data que define a série: a próxima ocorrência conta daqui, e adiar não a altera.';
