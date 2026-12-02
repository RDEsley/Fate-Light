-- A listagem de clientes contava as empresas/marcas trazendo todas as linhas de
-- client_entities para o servidor, cortadas em 1.000 pelo PostgREST, e filtrava o recorte
-- "com empresas" por uma lista de ids na URL, que cresce até estourar o tamanho aceito. A view
-- passa a expor a contagem já agregada; a tela filtra e mostra por ela.
--
-- Só entra coluna nova no fim: `create or replace view` não reordena as existentes.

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
      where charge.status = 'pending' and charge.due_date < current_date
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

comment on view public.client_directory is
  'Clientes com totais operacionais já agregados, para ordenar e paginar a listagem sem trazer cobranças aninhadas. first_paid_at é o primeiro pagamento confirmado, início da parceria; active_entities conta empresas/marcas ativas.';
