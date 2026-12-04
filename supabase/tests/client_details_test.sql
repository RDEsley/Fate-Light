begin;

select plan(5);

insert into auth.users (id, email)
values ('95959595-9595-4959-8959-959595959595', 'client-details@example.test');

select set_config('request.jwt.claim.sub', '95959595-9595-4959-8959-959595959595', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Client Details', 'Workspace Client Details',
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

select lives_ok(
  $$insert into public.clients (workspace_id, kind, name, details)
    values (current_setting('test.workspace')::uuid, 'company', 'Cliente Detalhado',
      'Acordo: reajuste anual em março')$$,
  'Membro grava a descrição ao criar o cliente'
);

select lives_ok(
  $$update public.clients set details = 'Acordo revisto'
    where workspace_id = current_setting('test.workspace')::uuid
      and name = 'Cliente Detalhado'$$,
  'Membro edita a descrição'
);

select results_eq(
  $$select details, notes from public.clients
    where workspace_id = current_setting('test.workspace')::uuid
      and name = 'Cliente Detalhado'$$,
  $$values ('Acordo revisto'::text, null::text)$$,
  'Descrição fica separada das observações'
);

select throws_ok(
  $$update public.clients set details = repeat('x', 10001)
    where workspace_id = current_setting('test.workspace')::uuid
      and name = 'Cliente Detalhado'$$,
  '23514',
  null,
  'Descrição acima do limite é recusada'
);

select * from finish();
rollback;
