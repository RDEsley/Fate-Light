begin;

select plan(31);

insert into auth.users (id, email)
values
  ('91919191-9191-4919-8919-919191919191', 'entities-owner@example.test'),
  ('92929292-9292-4929-8929-929292929292', 'entities-other@example.test');

select set_config('request.jwt.claim.sub', '91919191-9191-4919-8919-919191919191', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Entities', 'Workspace Entities A',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria workspace A'
);

select set_config(
  'test.workspace_a',
  (select id::text from public.workspaces
    where created_by = '91919191-9191-4919-8919-919191919191'::uuid),
  true
);

reset role;
select set_config('request.jwt.claim.sub', '92929292-9292-4929-8929-929292929292', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Other', 'Workspace Entities B',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria workspace B'
);

select set_config(
  'test.workspace_b',
  (select id::text from public.workspaces
    where created_by = '92929292-9292-4929-8929-929292929292'::uuid),
  true
);

reset role;
-- auth.uid() lÃª o JWT mesmo com role postgres; precisa ser o owner do workspace alvo.
select set_config('request.jwt.claim.sub', '91919191-9191-4919-8919-919191919191', true);
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values
  (
    '91919191-0001-4919-8919-919191919191',
    current_setting('test.workspace_a')::uuid,
    'person', 'Richard', 'active'
  ),
  (
    '91919191-0002-4919-8919-919191919191',
    current_setting('test.workspace_a')::uuid,
    'company', 'Richard â€” DX', 'active'
  );

insert into public.client_entities (
  id, workspace_id, client_id, entity_type, display_name, status, created_by, updated_by
) values (
  '91919191-00e1-4919-8919-919191919191',
  current_setting('test.workspace_a')::uuid,
  '91919191-0001-4919-8919-919191919191',
  'company',
  'Fate Eight Tech',
  'active',
  '91919191-9191-4919-8919-919191919191',
  '91919191-9191-4919-8919-919191919191'
);

insert into public.client_services (
  id, workspace_id, client_id, client_entity_id, name, company_revenue, media_budget,
  billing_type, start_date, next_due_date, status, created_by, updated_by
) values (
  '91919191-00a1-4919-8919-919191919191',
  current_setting('test.workspace_a')::uuid,
  '91919191-0001-4919-8919-919191919191',
  '91919191-00e1-4919-8919-919191919191',
  'GestÃ£o Ads',
  500, 1000, 'monthly', date '2026-01-01', date '2026-02-01', 'active',
  '91919191-9191-4919-8919-919191919191',
  '91919191-9191-4919-8919-919191919191'
);

insert into public.charges (
  id, workspace_id, client_id, client_entity_id, client_service_id, description, due_date,
  company_revenue, media_budget, additional_fee, status, created_by, updated_by
) values (
  '91919191-00c1-4919-8919-919191919191',
  current_setting('test.workspace_a')::uuid,
  '91919191-0001-4919-8919-919191919191',
  '91919191-00e1-4919-8919-919191919191',
  '91919191-00a1-4919-8919-919191919191',
  'GestÃ£o Ads',
  date '2026-02-01',
  500, 1000, 0, 'pending',
  '91919191-9191-4919-8919-919191919191',
  '91919191-9191-4919-8919-919191919191'
);

select set_config('request.jwt.claim.sub', '92929292-9292-4929-8929-929292929292', true);
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  '92929292-0001-4929-8929-929292929292',
  current_setting('test.workspace_b')::uuid,
  'person', 'Outro', 'active'
);

-- Isolamento: workspace B nÃ£o vÃª entity de A.
set local role authenticated;

select is_empty(
  $$select id from public.client_entities
    where id = '91919191-00e1-4919-8919-919191919191'::uuid$$,
  'Entity de outro workspace Ã© invisÃ­vel'
);

select throws_ok(
  $$insert into public.client_entities (
      workspace_id, client_id, entity_type, display_name, status
    ) values (
      current_setting('test.workspace_a')::uuid,
      '91919191-0001-4919-8919-919191919191',
      'company', 'Invasora', 'active'
    )$$,
  '42501',
  null,
  'NÃ£o cria entity em workspace alheio'
);

reset role;
-- Integridade: entity de outro cliente no mesmo workspace Ã© rejeitada.
select throws_ok(
  $$insert into public.charges (
      workspace_id, client_id, client_entity_id, description, due_date,
      company_revenue, media_budget, additional_fee, status
    ) values (
      current_setting('test.workspace_a')::uuid,
      '91919191-0002-4919-8919-919191919191',
      '91919191-00e1-4919-8919-919191919191',
      'Cross client',
      date '2026-03-01',
      10, 0, 0, 'pending'
    )$$,
  '23503',
  null,
  'Entity de outro cliente nÃ£o pode ser ligada'
);

-- Nome ativo duplicado no mesmo cliente.
select set_config('request.jwt.claim.sub', '91919191-9191-4919-8919-919191919191', true);
set local role authenticated;

select throws_ok(
  $$insert into public.client_entities (
      workspace_id, client_id, entity_type, display_name, status
    ) values (
      current_setting('test.workspace_a')::uuid,
      '91919191-0001-4919-8919-919191919191',
      'brand', 'fate eight tech', 'active'
    )$$,
  '23505',
  null,
  'Display name ativo duplicado Ã© bloqueado'
);

select is(
  has_table_privilege('authenticated', 'public.client_entities', 'INSERT'), false,
  'Authenticated não recebe INSERT amplo na tabela de entities'
);
select is(
  has_column_privilege('authenticated', 'public.client_entities', 'display_name', 'INSERT'), true,
  'Authenticated pode inserir campos de negócio da entity'
);
select is(
  has_column_privilege('authenticated', 'public.client_entities', 'id', 'INSERT'), false,
  'Authenticated não define id da entity'
);
select is(
  has_column_privilege('authenticated', 'public.client_entities', 'updated_by', 'UPDATE'), false,
  'Authenticated não altera updated_by diretamente'
);
select results_eq(
  $$select count(distinct trigger_name)::int from information_schema.triggers
    where event_object_schema='public' and event_object_table='client_entities'$$,
  $$select 3$$,
  'Entity possui triggers de timestamp, autoria e auditoria'
);
reset role;
update public.client_entities set updated_at='2020-01-01 00:00:00+00',
  updated_by='92929292-9292-4929-8929-929292929292'::uuid
where id='91919191-00e1-4919-8919-919191919191'::uuid;
set local role authenticated;
update public.client_entities set notes='Atualização auditada'
where id='91919191-00e1-4919-8919-919191919191'::uuid;
select ok(
  (select updated_at > '2020-01-01 00:00:00+00' from public.client_entities
    where id='91919191-00e1-4919-8919-919191919191'::uuid),
  'Trigger atualiza updated_at'
);
select results_eq(
  $$select updated_by::text from public.client_entities
    where id='91919191-00e1-4919-8919-919191919191'::uuid$$,
  $$select '91919191-9191-4919-8919-919191919191'$$,
  'Trigger controla updated_by pelo usuário autenticado'
);

-- settle herda entity na prÃ³xima cobranÃ§a.
select results_eq(
  $$select public.settle_charge_and_schedule_next(
      '91919191-00c1-4919-8919-919191919191'::uuid, 'Pix'
    )$$,
  $$select date '2026-03-01'$$,
  'Settle agenda prÃ³ximo ciclo'
);

select results_eq(
  $$select client_entity_id::text from public.charges
    where client_service_id = '91919191-00a1-4919-8919-919191919191'::uuid
      and due_date = date '2026-03-01'$$,
  $$select '91919191-00e1-4919-8919-919191919191'$$,
  'PrÃ³xima cobranÃ§a automÃ¡tica herda entity'
);

-- ConsolidaÃ§Ã£o: preparar origem com valores.
reset role;
update public.clients set
  trade_name = 'DX Comercial', tax_id = '12345678901', notes = 'Contato histórico preservado'
where id = '91919191-0002-4919-8919-919191919191'::uuid;

insert into public.client_contacts (
  id, workspace_id, client_id, name, email, is_primary
) values (
  '91919191-00f1-4919-8919-919191919191', current_setting('test.workspace_a')::uuid,
  '91919191-0002-4919-8919-919191919191', 'Contato DX', 'dx@example.test', true
);

insert into public.activity_events (
  id, workspace_id, client_id, entity_type, entity_id, action, summary
) values (
  '91919191-00f2-4919-8919-919191919191', current_setting('test.workspace_a')::uuid,
  '91919191-0002-4919-8919-919191919191', 'client',
  '91919191-0002-4919-8919-919191919191', 'client.updated', 'Evento anterior à consolidação'
);

insert into public.client_services (
  id, workspace_id, client_id, name, company_revenue, media_budget,
  billing_type, start_date, next_due_date, status
) values (
  '91919191-00a2-4919-8919-919191919191',
  current_setting('test.workspace_a')::uuid,
  '91919191-0002-4919-8919-919191919191',
  'SEO DX',
  200, 300, 'monthly', date '2026-01-01', date '2026-02-01', 'active'
);

insert into public.charges (
  id, workspace_id, client_id, client_service_id, description, due_date,
  company_revenue, media_budget, additional_fee, status, paid_at, payment_method
) values (
  '91919191-00c2-4919-8919-919191919191',
  current_setting('test.workspace_a')::uuid,
  '91919191-0002-4919-8919-919191919191',
  '91919191-00a2-4919-8919-919191919191',
  'SEO DX pago',
  date '2026-01-15',
  200, 300, 0, 'paid', '2026-01-15 12:00:00+00', 'Pix'
);

insert into public.expenses (
  id, workspace_id, client_id, description, category, amount, due_date, status, paid_at, expense_type
) values (
  '91919191-00b1-4919-8919-919191919191',
  current_setting('test.workspace_a')::uuid,
  '91919191-0002-4919-8919-919191919191',
  'Ferramenta DX',
  'software',
  50, date '2026-01-10', 'paid', '2026-01-10 12:00:00+00', 'variable'
);

insert into public.domains (
  id, workspace_id, client_id, domain, expires_on, status, payment_responsibility
) values (
  '91919191-00d1-4919-8919-919191919191',
  current_setting('test.workspace_a')::uuid,
  '91919191-0002-4919-8919-919191919191',
  'dx.example',
  date '2026-12-01',
  'active',
  'Empresa'
);

select set_config('request.jwt.claim.sub', '91919191-9191-4919-8919-919191919191', true);
reset role;
insert into public.manual_alerts (workspace_id, title, due_on, client_id)
select workspace_id, 'Lembrete da origem', current_date, id
from public.clients where id = '91919191-0002-4919-8919-919191919191'::uuid;

set local role authenticated;

select results_eq(
  $$select (public.preview_consolidate_client_into_entity(
      '91919191-0002-4919-8919-919191919191'::uuid,
      '91919191-0001-4919-8919-919191919191'::uuid
    ) ->> 'ok')$$,
  $$select 'true'$$,
  'PrÃ©via de consolidaÃ§Ã£o ok'
);

select results_eq(
  $$select (public.consolidate_client_into_entity(
      '91919191-0002-4919-8919-919191919191'::uuid,
      '91919191-0001-4919-8919-919191919191'::uuid,
      'DX Dedetizadora',
      'company',
      'CONSOLIDAR'
    ) ->> 'ok')$$,
  $$select 'true'$$,
  'ConsolidaÃ§Ã£o executa'
);

select results_eq(
  $$select client_id::text from public.manual_alerts where title = 'Lembrete da origem'$$,
  $$select '91919191-0001-4919-8919-919191919191'$$,
  'Lembretes vinculados acompanham o cliente consolidado'
);

select results_eq(
  $$select commercial_status from public.clients
    where id = '91919191-0002-4919-8919-919191919191'::uuid$$,
  $$select 'archived'$$,
  'Origem fica arquivada'
);

select results_eq(
  $$select count(*)::int from public.charges
    where client_id = '91919191-0001-4919-8919-919191919191'::uuid
      and client_entity_id = (
        select id from public.client_entities
        where client_id = '91919191-0001-4919-8919-919191919191'::uuid
          and display_name = 'DX Dedetizadora'
      )$$,
  $$select 1$$,
  'CobranÃ§as movidas sem duplicar'
);

select results_eq(
  $$select coalesce(sum(company_revenue),0)::numeric from public.charges
    where client_entity_id = (
      select id from public.client_entities
      where display_name = 'DX Dedetizadora'
        and client_id = '91919191-0001-4919-8919-919191919191'::uuid
    )
    and status = 'paid'$$,
  $$select 200::numeric$$,
  'Receita prÃ³pria preservada'
);

select results_eq(
  $$select coalesce(sum(media_budget),0)::numeric from public.charges
    where client_entity_id = (
      select id from public.client_entities
      where display_name = 'DX Dedetizadora'
        and client_id = '91919191-0001-4919-8919-919191919191'::uuid
    )
    and status <> 'cancelled'$$,
  $$select 300::numeric$$,
  'Verba de mÃ­dia preservada'
);

select results_eq(
  $$select coalesce(sum(amount),0)::numeric from public.expenses
    where client_entity_id = (
      select id from public.client_entities
      where display_name = 'DX Dedetizadora'
        and client_id = '91919191-0001-4919-8919-919191919191'::uuid
    )
    and status = 'paid'$$,
  $$select 50::numeric$$,
  'Despesas preservadas'
);

select results_eq(
  $$select client_service_id is not null from public.charges
    where id = '91919191-00c2-4919-8919-919191919191'::uuid$$,
  $$select true$$,
  'VÃ­nculo cobranÃ§aâ†”serviÃ§o preservado'
);

select results_eq(
  $$select count(*)::int from public.client_contacts
    where client_id='91919191-0002-4919-8919-919191919191'::uuid$$,
  $$select 1$$,
  'Consolidação preserva contatos na origem arquivada'
);
select results_eq(
  $$select client_id::text from public.activity_events
    where id='91919191-00f2-4919-8919-919191919191'::uuid$$,
  $$select '91919191-0002-4919-8919-919191919191'$$,
  'Consolidação não reescreve eventos históricos'
);
select results_eq(
  $$select count(*)::int from public.activity_events
    where action='client.consolidated'
      and event_data->>'source_client_id'='91919191-0002-4919-8919-919191919191'$$,
  $$select 1$$,
  'Consolidação cria um novo evento imutável'
);
select results_eq(
  $$select tax_id from public.client_entities
    where display_name='DX Dedetizadora' and client_id='91919191-0001-4919-8919-919191919191'::uuid$$,
  $$select '12345678901'$$,
  'Metadata inequívoca da origem é copiada para a entity'
);
select results_eq(
  $$select legal_name is null from public.client_entities
    where display_name='DX Dedetizadora' and client_id='91919191-0001-4919-8919-919191919191'::uuid$$,
  $$select true$$,
  'Consolidação não inventa legal_name a partir do nome do cliente'
);
select results_eq(
  $$select event_data #>> '{preserved,contacts}' from public.activity_events
    where action='client.consolidated' order by occurred_at desc limit 1$$,
  $$select '1'$$,
  'Evento registra a quantidade de contatos preservados'
);

-- Outro workspace nÃ£o consolida clientes de A.
select set_config('request.jwt.claim.sub', '92929292-9292-4929-8929-929292929292', true);
set local role authenticated;

select throws_ok(
  $$select public.preview_consolidate_client_into_entity(
      '91919191-0002-4919-8919-919191919191'::uuid,
      '92929292-0001-4929-8929-929292929292'::uuid
    )$$,
  '42501',
  null,
  'Workspace B nÃ£o consolida clientes de A'
);

select * from finish();
rollback;
