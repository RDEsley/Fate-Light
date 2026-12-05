begin;

select plan(7);

insert into auth.users (id, email)
values ('96969696-9696-4969-8969-969696969696', 'paused-dashboard@example.test');

select set_config('request.jwt.claim.sub', '96969696-9696-4969-8969-969696969696', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Pausa', 'Workspace Pausa',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '96969696-9696-4969-8969-969696969696'::uuid),
  true
);

reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  '96969696-0001-4969-8969-969696969696',
  current_setting('test.workspace')::uuid,
  'company', 'Cliente em pausa', 'active'
);
set local role authenticated;

select lives_ok(
  $$select public.apply_service_to_client(
    '96969696-0001-4969-8969-969696969696'::uuid, null,
    'Gestão pausável', null,
    500, 'none', 0, 0, 0, true,
    'monthly', current_date - 40, current_date - 10, 1,
    null, null, null, null, null
  )$$,
  'Aplica um serviço mensal com a cobrança do ciclo já vencida'
);

select set_config(
  'test.service',
  (select id::text from public.client_services
    where client_id = '96969696-0001-4969-8969-969696969696'::uuid limit 1),
  true
);

select results_eq(
  $$select overdue_charges from public.dashboard_financial_summary(
      current_setting('test.workspace')::uuid,
      current_date - 30, current_date, current_date, current_date,
      current_date + 7, current_date + 30
    )$$,
  $$values (1::bigint)$$,
  'Com o serviço ativo, a cobrança vencida entra no painel'
);

select lives_ok(
  $$select public.set_client_service_state(current_setting('test.service')::uuid, 'paused')$$,
  'Pausa o serviço'
);

select results_eq(
  $$select overdue_charges from public.dashboard_financial_summary(
      current_setting('test.workspace')::uuid,
      current_date - 30, current_date, current_date, current_date,
      current_date + 7, current_date + 30
    )$$,
  $$values (0::bigint)$$,
  'Serviço pausado tira a cobrança dos alertas do painel (ADR-0015)'
);

select results_eq(
  $$select own_pending > 0 from public.dashboard_financial_summary(
      current_setting('test.workspace')::uuid,
      '0001-01-01', current_date, current_date, current_date,
      current_date + 7, current_date + 30
    )$$,
  $$values (true)$$,
  'A receita pendente continua contando a cobrança: pausar não perdoa a dívida'
);

select ok(
  exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname in (
        'charges_workspace_source_charge_idx',
        'whatsapp_deliveries_workspace_charge_idx',
        'whatsapp_deliveries_workspace_client_idx'
      )
    group by schemaname
    having count(*) = 3
  ),
  'As três chaves estrangeiras compostas têm índice'
);

select * from finish();
rollback;
