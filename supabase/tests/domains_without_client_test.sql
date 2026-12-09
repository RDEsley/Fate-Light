begin;

select plan(5);

insert into auth.users (id, email)
values ('96969696-9696-4969-8969-969696969696', 'domains-without-client@example.test');

select set_config('request.jwt.claim.sub', '96969696-9696-4969-8969-969696969696', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Domains', 'Workspace Domains',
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

select lives_ok(
  $$insert into public.domains (
      workspace_id, domain, expires_on, payment_responsibility
    ) values (
      current_setting('test.workspace')::uuid, 'minhaempresa.example', date '2027-03-01', 'Empresa'
    )$$,
  'Domínio da própria empresa entra sem cliente'
);

select results_eq(
  $$select overdue, due_today, due_this_week
    from public.domain_operational_summary(
      current_setting('test.workspace')::uuid, date '2027-02-15', date '2027-03-17'
    )$$,
  $$values (0::bigint, 0::bigint, 1::bigint)$$,
  'O resumo conta o domínio sem cliente'
);

select results_eq(
  $$select count(*) from public.activity_events
    where workspace_id = current_setting('test.workspace')::uuid
      and entity_type = 'domain' and client_id is null$$,
  $$values (1::bigint)$$,
  'O histórico registra o domínio sem cliente'
);

select throws_ok(
  $$insert into public.domains (
      workspace_id, domain, expires_on, payment_responsibility, client_entity_id
    ) values (
      current_setting('test.workspace')::uuid, 'orfao.example', date '2027-03-01', 'Empresa',
      gen_random_uuid()
    )$$,
  '23514',
  null,
  'Empresa/marca sem cliente é recusada'
);

select * from finish();
rollback;
