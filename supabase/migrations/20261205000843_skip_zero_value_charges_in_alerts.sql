-- Ciclo de R$ 0 (cortesia ou mês gratuito de promoção) não é dívida. Até aqui ele contava como
-- cobrança vencida no painel e no card do cliente e, pior, entrava nos lembretes do WhatsApp:
-- o cliente em cortesia receberia lembrete de pagamento de um valor zero.
-- As três definições abaixo são cópias das vigentes com um único filtro a mais,
-- `gross_total > 0`; nada mais muda. O ciclo continua existindo e é confirmado na tela.

-- 1. Painel: vencidas e a vencer na semana (vigente: 20260909115828).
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
        and expense.paid_at >= (p_start::timestamp at time zone (
          select workspace.timezone from public.workspaces as workspace where workspace.id = p_workspace_id
        ))
        and expense.paid_at < ((p_end + 1)::timestamp at time zone (
          select workspace.timezone from public.workspaces as workspace where workspace.id = p_workspace_id
        ))
    ), 0),
    (select count(*) from public.charges where workspace_id = p_workspace_id and status = 'pending' and gross_total > 0 and due_date < p_today),
    (select count(*) from public.charges where workspace_id = p_workspace_id and status = 'pending' and gross_total > 0 and due_date between p_today and p_next_week),
    (select count(*) from public.expenses where workspace_id = p_workspace_id and status = 'pending' and due_date < p_today),
    (select count(*) from public.expenses where workspace_id = p_workspace_id and status = 'pending' and due_date between p_today and p_next_week),
    (select count(*) from public.domains where workspace_id = p_workspace_id and status = 'active' and expires_on < p_today),
    (select count(*) from public.domains where workspace_id = p_workspace_id and status = 'active' and expires_on between p_today and p_next_month),
    (select count(*) from public.clients where workspace_id = p_workspace_id and commercial_status = 'active' and archived_at is null),
    (select count(*) from public.client_entities
      where workspace_id = p_workspace_id and status = 'active' and archived_at is null)
  where (select private.is_active_workspace_owner(p_workspace_id));
$$;

revoke all on function public.dashboard_financial_summary(uuid, date, date, date, date, date, date)
  from public, anon, authenticated;
grant execute on function public.dashboard_financial_summary(uuid, date, date, date, date, date, date)
  to authenticated;

-- 2. Lista de clientes: contador de vencidas do card (vigente: 20261202013652). Mesmas
--    colunas na mesma ordem, então `create or replace view` basta.
create or replace view public.client_directory
with (security_invoker = true) as
select
  client.id,
  client.workspace_id,
  client.name,
  client.trade_name,
  client.email,
  client.phone,
  client.website,
  client.links,
  client.notes,
  client.commercial_status,
  client.archived_at,
  case client.commercial_status
    when 'active' then 0
    when 'budget' then 1
    when 'pending' then 2
    when 'inactive' then 3
    when 'blacklist' then 4
    else 5
  end as status_rank,
  coalesce(service_totals.active_services, 0) as active_services,
  service_totals.first_service_start,
  coalesce(charge_totals.lifetime_revenue, 0)::numeric(15,2) as lifetime_revenue,
  coalesce(charge_totals.overdue_charges, 0) as overdue_charges,
  coalesce(domain_totals.expiring_domains, 0) as expiring_domains,
  charge_totals.first_paid_at,
  coalesce(entity_totals.active_entities, 0) as active_entities
from public.clients as client
left join lateral (
  select
    count(*) filter (where service.status = 'active') as active_services,
    min(service.start_date) as first_service_start
  from public.client_services as service
  where service.workspace_id = client.workspace_id
    and service.client_id = client.id
) as service_totals on true
left join lateral (
  select
    sum(charge.company_revenue) filter (where charge.status = 'paid') as lifetime_revenue,
    count(*) filter (
      where charge.status = 'pending' and charge.gross_total > 0
        and charge.due_date < current_date
    ) as overdue_charges,
    min(charge.paid_at) filter (where charge.status = 'paid') as first_paid_at
  from public.charges as charge
  where charge.workspace_id = client.workspace_id
    and charge.client_id = client.id
) as charge_totals on true
left join lateral (
  select count(*) as expiring_domains
  from public.domains as domain
  where domain.workspace_id = client.workspace_id
    and domain.client_id = client.id
    and domain.status = 'active'
    and domain.expires_on <= current_date + 30
) as domain_totals on true
left join lateral (
  select count(*) as active_entities
  from public.client_entities as entity
  where entity.workspace_id = client.workspace_id
    and entity.client_id = client.id
    and entity.status = 'active'
    and entity.archived_at is null
) as entity_totals on true;

-- 3. WhatsApp: reserva e reenvio de lembretes (vigente: 20261202015327).
create or replace function public.claim_whatsapp_reminders(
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
      and charge.gross_total > 0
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
      and charge.gross_total > 0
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
