begin;

select plan(6);

insert into auth.users (id, email)
values ('96969696-9696-4969-8969-969696969696', 'client-commission@example.test');

select set_config('request.jwt.claim.sub', '96969696-9696-4969-8969-969696969696', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Commission', 'Workspace Commission',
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

insert into public.clients (workspace_id, kind, name)
values (current_setting('test.workspace')::uuid, 'company', 'Cliente Comissionado');

select lives_ok(
  $$update public.clients
    set commission_threshold = 10000.00, commission_rate = 2.50
    where workspace_id = current_setting('test.workspace')::uuid
      and name = 'Cliente Comissionado'$$,
  'Membro salva limite e percentual da comissão'
);

select results_eq(
  $$select commission_threshold::text, commission_rate::text from public.clients
    where workspace_id = current_setting('test.workspace')::uuid
      and name = 'Cliente Comissionado'$$,
  $$values ('10000.00'::text, '2.50'::text)$$,
  'Termos ficam gravados sem arredondar'
);

select throws_ok(
  $$update public.clients set commission_rate = null
    where workspace_id = current_setting('test.workspace')::uuid
      and name = 'Cliente Comissionado'$$,
  '23514',
  null,
  'Limite sem percentual é recusado'
);

select throws_ok(
  $$update public.clients set commission_rate = 100.01
    where workspace_id = current_setting('test.workspace')::uuid
      and name = 'Cliente Comissionado'$$,
  '23514',
  null,
  'Percentual acima de 100% é recusado'
);

select lives_ok(
  $$update public.clients set commission_threshold = null, commission_rate = null
    where workspace_id = current_setting('test.workspace')::uuid
      and name = 'Cliente Comissionado'$$,
  'Termos podem ser apagados juntos'
);

select * from finish();
rollback;
