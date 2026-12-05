begin;

select plan(6);

insert into auth.users (id, email)
values ('97979797-9797-4979-8979-979797979797', 'accent-search@example.test');

select set_config('request.jwt.claim.sub', '97979797-9797-4979-8979-979797979797', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Acentos', 'Workspace Acentos',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '97979797-9797-4979-8979-979797979797'::uuid),
  true
);

-- O dono grava pelo papel authenticated: a coluna gerada precisa ser calculada com os
-- privilégios dele, não só pelos do dono das tabelas.
select lives_ok(
  $$insert into public.clients (workspace_id, kind, name, trade_name, commercial_status)
    values (
      current_setting('test.workspace')::uuid,
      'company', 'Sérgio Ávila', 'Padaria São João', 'active'
    )$$,
  'O dono cria um cliente com acentos'
);

-- O id é gerado pelo banco: o papel authenticated não grava essa coluna.
select set_config(
  'test.client',
  (select id::text from public.clients
    where workspace_id = current_setting('test.workspace')::uuid and name = 'Sérgio Ávila'),
  true
);

select is(
  (select search_text from public.clients
    where id = current_setting('test.client')::uuid),
  'sergio avila padaria sao joao ',
  'A coluna de busca guarda o texto sem acento e em minúsculas'
);

select is(
  (select count(*)::int from public.clients
    where workspace_id = current_setting('test.workspace')::uuid
      and search_text ilike '%sergio%'),
  1,
  '"sergio" acha "Sérgio"'
);

select lives_ok(
  $$insert into public.client_entities (workspace_id, client_id, display_name, legal_name)
    values (
      current_setting('test.workspace')::uuid,
      current_setting('test.client')::uuid,
      'Café Ação', 'Café Ação Comércio Ltda'
    )$$,
  'O dono cria uma empresa/marca com acentos'
);

select is(
  (select count(*)::int from public.client_entities
    where workspace_id = current_setting('test.workspace')::uuid
      and search_text ilike '%cafe acao comercio%'),
  1,
  'A razão social também é encontrada sem acento'
);

select * from finish();
rollback;
