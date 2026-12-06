begin;

select plan(10);

insert into auth.users (id, email)
values ('57575757-5757-4575-8575-575757575757', 'categories@example.test');

select set_config('request.jwt.claim.sub', '57575757-5757-4575-8575-575757575757', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Categorias', 'Workspace Categorias',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '57575757-5757-4575-8575-575757575757'::uuid),
  true
);

select lives_ok(
  $$insert into public.expenses (
      workspace_id, description, category, amount, due_date, expense_type, status
    ) values (
      current_setting('test.workspace')::uuid, 'Servidor', 'hosting', 90, '2026-12-10',
      'fixed', 'pending'
    )$$,
  'Categoria padrão continua aceita'
);

select lives_ok(
  $$insert into public.expenses (
      workspace_id, description, category, amount, due_date, expense_type, status
    ) values (
      current_setting('test.workspace')::uuid, 'Aluguel da sala', 'Coworking', 600, '2026-12-10',
      'fixed', 'pending'
    )$$,
  'Despesa aceita uma categoria própria'
);

select throws_ok(
  $$insert into public.expenses (
      workspace_id, description, category, amount, due_date, expense_type, status
    ) values (
      current_setting('test.workspace')::uuid, 'Código inventado', 'travel', 50, '2026-12-10',
      'variable', 'pending'
    )$$,
  '23514',
  null,
  'Nome próprio não pode se passar por código interno'
);

select throws_ok(
  $$insert into public.expenses (
      workspace_id, description, category, amount, due_date, expense_type, status
    ) values (
      current_setting('test.workspace')::uuid, 'Espaços sobrando', ' Coworking ', 50,
      '2026-12-10', 'variable', 'pending'
    )$$,
  '23514',
  null,
  'Nome próprio chega sem espaço nas pontas'
);

select lives_ok(
  $$insert into public.expense_categories (workspace_id, name)
    values (current_setting('test.workspace')::uuid, 'Coworking')$$,
  'O dono salva a categoria como opção do workspace'
);

select throws_ok(
  $$insert into public.expense_categories (workspace_id, name)
    values (current_setting('test.workspace')::uuid, 'coworking')$$,
  '23514',
  null,
  'A opção segue o mesmo formato da despesa'
);

select lives_ok(
  $$update public.expense_categories
    set active = false, archived_at = now()
    where workspace_id = current_setting('test.workspace')::uuid and name = 'Coworking'$$,
  'Tirar da lista arquiva a opção'
);

select results_eq(
  $$select category from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid and description = 'Aluguel da sala'$$,
  $$values ('Coworking'::text)$$,
  'Arquivar a opção não mexe nas despesas que já a usam'
);

select lives_ok(
  $$insert into public.expense_categories (workspace_id, name)
    values (current_setting('test.workspace')::uuid, 'Coworking')$$,
  'A mesma categoria pode voltar à lista depois de arquivada'
);

select * from finish();
rollback;
