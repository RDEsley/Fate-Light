begin;

select plan(5);

insert into auth.users (id, email)
values ('95959595-9595-4959-8959-959595959595', 'paused-directory@example.test');

select set_config('request.jwt.claim.sub', '95959595-9595-4959-8959-959595959595', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Pausa Lista', 'Workspace Pausa Lista',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '95959595-9595-4959-8959-959595959595'::uuid),
  true
);

reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  '95959595-0001-4959-8959-959595959595',
  current_setting('test.workspace')::uuid,
  'company', 'Cliente em pausa', 'active'
);
set local role authenticated;

select lives_ok(
  $$select public.apply_service_to_client(
    '95959595-0001-4959-8959-959595959595'::uuid, null,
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
    where client_id = '95959595-0001-4959-8959-959595959595'::uuid limit 1),
  true
);

select results_eq(
  $$select overdue_charges from public.client_directory
      where id = '95959595-0001-4959-8959-959595959595'::uuid$$,
  $$values (1::bigint)$$,
  'Com o serviço ativo, a cobrança vencida aparece na listagem de clientes'
);

select lives_ok(
  $$select public.set_client_service_state(current_setting('test.service')::uuid, 'paused')$$,
  'Pausa o serviço'
);

select results_eq(
  $$select overdue_charges from public.client_directory
      where id = '95959595-0001-4959-8959-959595959595'::uuid$$,
  $$values (0::bigint)$$,
  'Serviço pausado tira a cobrança do contador de vencidas da listagem (ADR-0015)'
);

select * from finish();
rollback;
