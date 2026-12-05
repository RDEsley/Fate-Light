begin;

select plan(4);

insert into auth.users (id, email)
values ('97979797-9797-4979-8979-979797979797', 'zero-value@example.test');

select set_config('request.jwt.claim.sub', '97979797-9797-4979-8979-979797979797', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Zero', 'Workspace Zero',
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

insert into public.clients (workspace_id, kind, name, commercial_status)
values (current_setting('test.workspace')::uuid, 'company', 'Cliente Cortesia', 'active');

select lives_ok(
  $$insert into public.charges (workspace_id, client_id, description, due_date, company_revenue, status)
    select client.workspace_id, client.id, item.description, current_date - 5, item.amount, 'pending'
    from public.clients as client
    cross join (values ('Cortesia', 0::numeric), ('Mensalidade', 100::numeric))
      as item (description, amount)
    where client.name = 'Cliente Cortesia'$$,
  'Cria um ciclo de R$ 0 e uma cobrança de R$ 100, ambos vencidos'
);

select results_eq(
  $$select overdue_charges from public.dashboard_financial_summary(
      current_setting('test.workspace')::uuid,
      current_date - 30, current_date, current_date, current_date,
      current_date + 7, current_date + 30
    )$$,
  $$values (1::bigint)$$,
  'Painel conta só a cobrança com valor como vencida'
);

select results_eq(
  $$select overdue_charges from public.client_directory
    where workspace_id = current_setting('test.workspace')::uuid
      and name = 'Cliente Cortesia'$$,
  $$values (1::bigint)$$,
  'Card do cliente conta só a cobrança com valor como vencida'
);

select * from finish();
rollback;
