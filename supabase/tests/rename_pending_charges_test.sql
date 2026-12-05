begin;

select plan(5);

insert into auth.users (id, email)
values ('98989898-9898-4989-8989-989898989898', 'rename-service@example.test');

select set_config('request.jwt.claim.sub', '98989898-9898-4989-8989-989898989898', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Rename', 'Workspace Rename',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '98989898-9898-4989-8989-989898989898'::uuid),
  true
);

reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  '98989898-0001-4989-8989-989898989898',
  current_setting('test.workspace')::uuid,
  'company', 'Cliente do renome', 'active'
);
set local role authenticated;

-- Venda única em 3 parcelas: "Site antigo · parcela 1/3" e assim por diante.
select lives_ok(
  $$select public.apply_service_to_client(
    '98989898-0001-4989-8989-989898989898'::uuid, null,
    'Site antigo', null,
    1500, 'none', 0, 0, 0, true,
    'single', current_date, current_date, 3,
    null, null, null, null, null
  )$$,
  'Aplica um serviço parcelado em três vezes'
);

select set_config(
  'test.service',
  (select id::text from public.client_services
    where client_id = '98989898-0001-4989-8989-989898989898'::uuid limit 1),
  true
);

-- Uma parcela com descrição editada à mão: o renome não pode atropelá-la.
reset role;
update public.charges set description = 'Parcela combinada à parte'
where client_service_id = current_setting('test.service')::uuid
  and description = 'Site antigo · parcela 3/3';
set local role authenticated;

select results_eq(
  $$select public.update_client_service(
    current_setting('test.service')::uuid,
    'Site novo', null,
    1500, 'none', 0, 0, 0, true,
    'single', current_date,
    null, null, null, null, null
  )$$,
  $$values ('updated'::text)$$,
  'Renomeia o serviço'
);

select results_eq(
  $$select description from public.charges
    where client_service_id = current_setting('test.service')::uuid
    order by due_date, description$$,
  $$values
    ('Site novo · parcela 1/3'::text),
    ('Site novo · parcela 2/3'::text),
    ('Parcela combinada à parte'::text)$$,
  'Pendentes com o nome antigo acompanham o novo; a editada à mão fica'
);

select results_eq(
  $$select name from public.client_services
    where id = current_setting('test.service')::uuid$$,
  $$values ('Site novo'::text)$$,
  'O serviço fica com o nome novo'
);

select * from finish();
rollback;
