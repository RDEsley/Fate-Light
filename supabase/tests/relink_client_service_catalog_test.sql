begin;

select plan(5);

insert into auth.users (id, email)
values ('99999999-9999-4999-8999-999999999999', 'relink-catalog@example.test');

select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999999', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Relink', 'Workspace Relink',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '99999999-9999-4999-8999-999999999999'::uuid),
  true
);

reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  '99999999-0001-4999-8999-999999999999',
  current_setting('test.workspace')::uuid,
  'company', 'Cliente do vínculo', 'active'
);
set local role authenticated;

-- Aplicar um serviço novo também o grava no catálogo e deixa o vínculo feito.
select lives_ok(
  $$select public.apply_service_to_client(
    '99999999-0001-4999-8999-999999999999'::uuid, null,
    'Consultoria de vínculo', null,
    800, 'none', 0, 0, 0, true,
    'monthly', current_date, current_date, 1,
    null, null, null, null, null
  )$$,
  'Aplica um serviço que entra no catálogo'
);

select set_config(
  'test.catalog',
  (select service_id::text from public.client_services
    where client_id = '99999999-0001-4999-8999-999999999999'::uuid limit 1),
  true
);

select lives_ok(
  $$update public.client_services set service_id = null
    where client_id = '99999999-0001-4999-8999-999999999999'::uuid$$,
  'O dono desliga o serviço do catálogo'
);

select lives_ok(
  $$update public.client_services set service_id = current_setting('test.catalog')::uuid
    where client_id = '99999999-0001-4999-8999-999999999999'::uuid$$,
  'O dono liga o serviço de novo ao item do catálogo'
);

select results_eq(
  $$select service_id::text from public.client_services
    where client_id = '99999999-0001-4999-8999-999999999999'::uuid$$,
  $$values (current_setting('test.catalog'))$$,
  'O vínculo fica gravado'
);

select * from finish();
rollback;
