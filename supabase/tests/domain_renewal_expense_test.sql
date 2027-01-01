begin;

select plan(7);

insert into auth.users (id, email)
values
  ('92929292-9292-4292-8292-929292929291', 'domain-renewal@example.test'),
  ('92929292-9292-4292-8292-929292929292', 'domain-renewal-other@example.test');

select set_config('request.jwt.claim.sub', '92929292-9292-4292-8292-929292929291', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Domain Renewal', 'Workspace Domain Renewal',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces where created_by = '92929292-9292-4292-8292-929292929291'::uuid),
  true
);

insert into public.domains (workspace_id, domain, expires_on, payment_responsibility)
values (current_setting('test.workspace')::uuid, 'exemplo.example', date '2027-01-20', 'Empresa');

select set_config('test.domain', (select id::text from public.domains), true);

select lives_ok(
  $$insert into public.expenses (
      workspace_id, description, category, amount, due_date, expense_type, domain_id,
      domain_renewal_on
    ) values (
      current_setting('test.workspace')::uuid, 'Renovação', 'domains', 40, date '2027-01-20',
      'variable', current_setting('test.domain')::uuid, date '2027-01-20'
    )$$,
  'Cria a despesa de renovação ligada ao domínio'
);

select throws_ok(
  $$insert into public.expenses (
      workspace_id, description, category, amount, due_date, expense_type, domain_id,
      domain_renewal_on
    ) values (
      current_setting('test.workspace')::uuid, 'Renovação repetida', 'domains', 40,
      date '2027-01-20', 'variable', current_setting('test.domain')::uuid, date '2027-01-20'
    )$$,
  '23505',
  null,
  'A mesma renovação não ganha duas despesas'
);

select lives_ok(
  $$insert into public.expenses (
      workspace_id, description, category, amount, due_date, expense_type, domain_id,
      domain_renewal_on
    ) values (
      current_setting('test.workspace')::uuid, 'Renovação seguinte', 'domains', 40,
      date '2028-01-20', 'variable', current_setting('test.domain')::uuid, date '2028-01-20'
    )$$,
  'O vencimento seguinte pode ter a própria despesa'
);

select throws_ok(
  $$update public.expenses set domain_renewal_on = null where description = 'Renovação'$$,
  '23514',
  null,
  'Vínculo com domínio exige o vencimento renovado'
);

select set_config('request.jwt.claim.sub', '92929292-9292-4292-8292-929292929292', true);
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Other Domain Renewal', 'Other Workspace Domain Renewal',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace vizinho'
);

select throws_ok(
  $$insert into public.expenses (
      workspace_id, description, category, amount, due_date, expense_type, domain_id,
      domain_renewal_on
    ) values (
      (select id from public.workspaces
        where created_by = '92929292-9292-4292-8292-929292929292'::uuid),
      'Domínio alheio', 'domains', 40, date '2029-01-20', 'variable',
      current_setting('test.domain')::uuid, date '2029-01-20'
    )$$,
  '23503',
  null,
  'Despesa não aponta para o domínio de outro workspace'
);

select * from finish();
rollback;
