-- A listagem de clientes divergia do painel e da ficha em três pontos:
--
-- 1. "Hoje" era `current_date`, que no Supabase é o dia em UTC. Das 21h à meia-noite em
--    Brasília, a cobrança que vence hoje já aparecia como vencida (e a de ontem, num fuso
--    adiantado, não aparecia). Agora o dia é o do fuso do workspace, como no painel (ADR-0006).
-- 2. `lifetime_revenue` somava só `company_revenue`. O adicional declarado como receita
--    (ADR-0018) e os extras recebidos na baixa (ADR-0030, que só têm adicional) ficavam de fora,
--    e o valor do cartão não fechava com a ficha do cliente nem com o painel.
-- 3. Só existia a quantidade de vencidas. `overdue_amount` traz o valor em atraso (bruto, o que
--    o cliente deve), para a lista mostrar e ordenar quem deve mais.
--
-- A view é a vigente (20261206014902) com essas três mudanças; a nova coluna vai no fim, como
-- `create or replace view` exige.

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
  coalesce(entity_totals.active_entities, 0) as active_entities,
  coalesce(charge_totals.overdue_amount, 0)::numeric(15,2) as overdue_amount
from public.clients as client
left join lateral (
  select coalesce(
    (select (now() at time zone workspace.timezone)::date
      from public.workspaces as workspace
      where workspace.id = client.workspace_id),
    current_date
  ) as today
) as local_day on true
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
    sum(
      charge.company_revenue
      + case when charge.additional_fee_is_revenue then charge.additional_fee else 0 end
    ) filter (where charge.status = 'paid') as lifetime_revenue,
    count(*) filter (where overdue.is_overdue) as overdue_charges,
    sum(charge.gross_total) filter (where overdue.is_overdue) as overdue_amount,
    min(charge.paid_at) filter (where charge.status = 'paid') as first_paid_at
  from public.charges as charge
  cross join lateral (
    select charge.status = 'pending' and charge.gross_total > 0
      and charge.due_date < local_day.today
      and not exists (
        select 1 from public.client_services as service
        where service.id = charge.client_service_id and service.status = 'paused'
      ) as is_overdue
  ) as overdue
  where charge.workspace_id = client.workspace_id
    and charge.client_id = client.id
) as charge_totals on true
left join lateral (
  select count(*) as expiring_domains
  from public.domains as domain
  where domain.workspace_id = client.workspace_id
    and domain.client_id = client.id
    and domain.status = 'active'
    and domain.expires_on <= local_day.today + 30
) as domain_totals on true
left join lateral (
  select count(*) as active_entities
  from public.client_entities as entity
  where entity.workspace_id = client.workspace_id
    and entity.client_id = client.id
    and entity.status = 'active'
    and entity.archived_at is null
) as entity_totals on true;

comment on column public.client_directory.overdue_amount is
  'Valor bruto das cobranças vencidas no dia do fuso do workspace, sem serviço pausado nem valor zero.';
