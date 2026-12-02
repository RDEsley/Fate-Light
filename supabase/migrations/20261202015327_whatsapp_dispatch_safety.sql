-- Lembretes do WhatsApp (ADR-0024, ajustes do ADR-0028):
-- 1. o agendador reserva em lotes (`p_limit` clientes por chamada), para a execução caber no
--    tempo da função e parar de reservar antes do limite em vez de deixar itens presos;
-- 2. `dispatch_started_at` marca o instante em que o envio à Meta começou. Uma entrega presa em
--    "sending" só é reservada de novo se o envio nunca começou; se começou, a Meta pode ter
--    aceitado a mensagem e repetir cobraria o cliente duas vezes, então ela termina como falha
--    não confirmada (mesma regra de 20261201225302);
-- 3. o status do webhook vale para todas as cobranças agrupadas na mesma mensagem;
-- 4. cliente em lista negra e serviço pausado não recebem lembrete (ADR-0015);
-- 5. o token vem decifrado do Vault (migration anterior), só no instante da reserva.

alter table public.whatsapp_reminder_deliveries add column dispatch_started_at timestamptz;

comment on column public.whatsapp_reminder_deliveries.dispatch_started_at is
  'Início do envio à Meta. Com ele preenchido, a entrega não é reenviada automaticamente.';

create index whatsapp_deliveries_message_root_idx
  on public.whatsapp_reminder_deliveries (split_part(wa_message_id, '#', 1))
  where wa_message_id is not null;

drop function public.claim_whatsapp_reminders(timestamptz);

create function public.claim_whatsapp_reminders(
  p_now timestamptz default null,
  p_limit integer default null
)
returns table (
  delivery_id uuid,
  workspace_id uuid,
  kind text,
  template_name text,
  template_language text,
  phone_number_id text,
  access_token text,
  header_image_url text,
  pix_key text,
  recipient_phone text,
  contact_name text,
  description text,
  amount numeric,
  due_date date
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_now timestamptz := coalesce(p_now, statement_timestamp());
begin
  if p_limit is not null and p_limit < 1 then
    raise invalid_parameter_value using message = 'claim limit must be positive';
  end if;

  with candidates as (
    select
      charge.workspace_id,
      charge.id as charge_id,
      charge.client_id,
      moment.kind,
      charge.due_date,
      (v_now at time zone workspace.timezone)::date as today,
      coalesce(preference.phone, regexp_replace(coalesce(client.phone, ''), '\D', '', 'g'))
        as recipient_phone,
      coalesce(nullif(btrim(preference.contact_name), ''), client.name) as contact_name
    from public.charges as charge
    join public.workspaces as workspace on workspace.id = charge.workspace_id
    join public.whatsapp_reminder_settings as settings
      on settings.workspace_id = charge.workspace_id and settings.enabled
    join private.whatsapp_credentials as credential
      on credential.workspace_id = charge.workspace_id
    join public.client_whatsapp_preferences as preference
      on preference.workspace_id = charge.workspace_id
      and preference.client_id = charge.client_id
      and preference.enabled
    join public.clients as client
      on client.workspace_id = charge.workspace_id and client.id = charge.client_id
    left join public.client_services as service
      on service.id = charge.client_service_id and service.workspace_id = charge.workspace_id
    cross join lateral (
      values
        ('before', settings.template_before, settings.days_before),
        ('due', settings.template_due, 0::smallint),
        ('overdue', settings.template_overdue, (-settings.days_after)::smallint)
    ) as moment (kind, template_name, offset_days)
    where charge.status = 'pending'
      and workspace.status = 'active'
      and client.commercial_status not in ('archived', 'blacklist')
      and (service.id is null or service.status <> 'paused')
      and moment.template_name is not null
      and (moment.kind = 'due' or moment.offset_days <> 0)
      and charge.due_date = (v_now at time zone workspace.timezone)::date + moment.offset_days
  )
  insert into public.whatsapp_reminder_deliveries (
    workspace_id, charge_id, client_id, kind, due_date, scheduled_on, recipient_phone,
    contact_name, status, attempts
  )
  select
    candidate.workspace_id, candidate.charge_id, candidate.client_id, candidate.kind,
    candidate.due_date, candidate.today, candidate.recipient_phone, candidate.contact_name,
    'sending', 0
  from candidates as candidate
  where candidate.recipient_phone <> ''
  on conflict on constraint whatsapp_deliveries_once do nothing;

  -- Uma execução interrompida não pode deixar entregas presas em "sending". Expira os itens
  -- de dias anteriores e encerra tentativas esgotadas no próprio dia.
  update public.whatsapp_reminder_deliveries as delivery
  set
    status = 'failed',
    error_message = coalesce(delivery.error_message, 'Agendamento expirado antes da confirmação do envio.'),
    status_at = v_now
  from public.workspaces as workspace
  where workspace.id = delivery.workspace_id
    and delivery.status = 'sending'
    and delivery.scheduled_on < (v_now at time zone workspace.timezone)::date;

  -- O envio começou e o resultado nunca foi gravado: a Meta pode ter aceitado a mensagem.
  update public.whatsapp_reminder_deliveries as delivery
  set
    status = 'failed',
    attempts = greatest(delivery.attempts, 3),
    error_message = coalesce(
      delivery.error_message,
      'Envio sem confirmação; não repetido para evitar mensagem duplicada.'
    ),
    status_at = v_now
  where delivery.status = 'sending'
    and delivery.dispatch_started_at is not null
    and delivery.dispatch_started_at < v_now - interval '15 minutes';

  update public.whatsapp_reminder_deliveries as delivery
  set
    status = 'failed',
    error_message = coalesce(delivery.error_message, 'Limite de tentativas atingido após uma interrupção.'),
    status_at = v_now
  from public.workspaces as workspace
  where workspace.id = delivery.workspace_id
    and delivery.status = 'sending'
    and delivery.attempts >= 3
    and delivery.scheduled_on = (v_now at time zone workspace.timezone)::date
    and delivery.status_at < v_now - interval '15 minutes';

  return query
  with eligible as (
    select delivery.id, delivery.workspace_id, delivery.client_id
    from public.whatsapp_reminder_deliveries as delivery
    join public.charges as charge on charge.id = delivery.charge_id
    join public.whatsapp_reminder_settings as settings
      on settings.workspace_id = delivery.workspace_id
    join private.whatsapp_credentials as credential
      on credential.workspace_id = delivery.workspace_id
    join public.workspaces as workspace on workspace.id = delivery.workspace_id
    join public.client_whatsapp_preferences as preference
      on preference.workspace_id = delivery.workspace_id
      and preference.client_id = delivery.client_id
    join public.clients as client
      on client.workspace_id = delivery.workspace_id and client.id = delivery.client_id
    left join public.client_services as service
      on service.id = charge.client_service_id and service.workspace_id = charge.workspace_id
    where preference.enabled
      and client.commercial_status not in ('archived', 'blacklist')
      and (service.id is null or service.status <> 'paused')
      and workspace.status = 'active'
      and charge.status = 'pending'
      and charge.due_date = delivery.due_date
      and settings.enabled
      and case delivery.kind
        when 'before' then settings.template_before is not null
        when 'due' then settings.template_due is not null
        when 'overdue' then settings.template_overdue is not null
      end
      and delivery.scheduled_on = (v_now at time zone workspace.timezone)::date
      and (
        (delivery.status = 'sending' and delivery.attempts = 0)
        or (delivery.status = 'failed' and delivery.attempts < 3)
        or (
          delivery.status = 'sending'
          and delivery.attempts < 3
          and delivery.dispatch_started_at is null
          and delivery.status_at < v_now - interval '15 minutes'
        )
      )
    for update of delivery skip locked
  ),
  -- O lote conta clientes, não entregas: as cobranças de um cliente no mesmo dia viram uma
  -- só mensagem e não podem ficar em lotes diferentes.
  chosen as (
    select distinct eligible.workspace_id, eligible.client_id
    from eligible
    order by eligible.workspace_id, eligible.client_id
    limit p_limit
  ),
  claimed as (
    update public.whatsapp_reminder_deliveries as delivery
    set
      status = 'sending',
      attempts = delivery.attempts + 1,
      error_message = null,
      dispatch_started_at = null,
      status_at = v_now
    from eligible, chosen, public.charges as charge,
      public.whatsapp_reminder_settings as settings,
      private.whatsapp_credentials as credential,
      vault.decrypted_secrets as secret
    where eligible.id = delivery.id
      and chosen.workspace_id = eligible.workspace_id
      and chosen.client_id = eligible.client_id
      and charge.id = delivery.charge_id
      and settings.workspace_id = delivery.workspace_id
      and credential.workspace_id = delivery.workspace_id
      and secret.id = credential.secret_id
    returning
      delivery.id,
      delivery.workspace_id,
      delivery.kind,
      case delivery.kind
        when 'before' then settings.template_before
        when 'due' then settings.template_due
        else settings.template_overdue
      end,
      settings.template_language,
      settings.phone_number_id,
      secret.decrypted_secret,
      settings.header_image_url,
      settings.pix_key,
      delivery.recipient_phone,
      delivery.contact_name,
      charge.description,
      charge.gross_total,
      delivery.due_date
  )
  select * from claimed;
end;
$$;

revoke all on function public.claim_whatsapp_reminders(timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.claim_whatsapp_reminders(timestamptz, integer) to service_role;

-- Chamado imediatamente antes do envio à Meta.
create function public.mark_whatsapp_dispatch(p_delivery_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.whatsapp_reminder_deliveries
  set dispatch_started_at = statement_timestamp()
  where id = any(p_delivery_ids)
    and status = 'sending';
$$;

revoke all on function public.mark_whatsapp_dispatch(uuid[]) from public, anon, authenticated;
grant execute on function public.mark_whatsapp_dispatch(uuid[]) to service_role;

-- Status vindo do webhook da Meta. Nunca regride (lido não volta a entregue); falha só vale
-- enquanto a mensagem não foi entregue. As cobranças agrupadas guardam "id#2", "id#3"... e
-- recebem o mesmo status da primeira.
create or replace function public.record_whatsapp_status(
  p_wa_message_id text,
  p_status text,
  p_error_message text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if p_status not in ('sent', 'delivered', 'read', 'failed')
    or p_wa_message_id is null
    or position('#' in p_wa_message_id) > 0 then
    return false;
  end if;

  update public.whatsapp_reminder_deliveries
  set
    status = p_status,
    error_message = case when p_status = 'failed' then left(p_error_message, 500) else null end,
    status_at = statement_timestamp()
  where split_part(wa_message_id, '#', 1) = p_wa_message_id
    and wa_message_id is not null
    and (
      case status
        when 'sending' then 0 when 'sent' then 1 when 'delivered' then 2 when 'read' then 3
        else 4
      end
    ) < (
      case p_status
        when 'sent' then 1 when 'delivered' then 2 when 'read' then 3 else 4
      end
    )
    and not (p_status = 'failed' and status in ('delivered', 'read'));

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;
