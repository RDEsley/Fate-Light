begin;

select plan(13);

insert into auth.users (id, email)
values
  ('91919191-9191-4191-8191-919191919191', 'expense-edit@example.test'),
  ('91919191-9191-4191-8191-919191919192', 'expense-edit-other@example.test');

select set_config('request.jwt.claim.sub', '91919191-9191-4191-8191-919191919191', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Expense Edit', 'Workspace Expense Edit',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces where created_by = '91919191-9191-4191-8191-919191919191'::uuid),
  true
);

insert into public.clients (workspace_id, kind, name, commercial_status)
values (current_setting('test.workspace')::uuid, 'company', 'Cliente da despesa', 'active');

select public.create_expense_with_recurrence(
  'Licença', 'software', 100, date '2026-01-31', 'fixed', 'pending', null, null, true
);

select set_config(
  'test.first', (select id::text from public.expenses where description = 'Licença'), true
);

select public.settle_expense_and_schedule_next(current_setting('test.first')::uuid);

select set_config(
  'test.second',
  (select id::text from public.expenses where description = 'Licença' and status = 'pending'),
  true
);

select is(
  public.update_pending_expense(
    current_setting('test.second')::uuid, 'Licença anual', 'software', 1000, date '2026-02-28',
    'company', true, false, null, null,
    (select id from public.clients where name = 'Cliente da despesa'), null, false, 'annual'
  ) ->> 'status',
  'updated',
  'Troca de mensal para anual sem encerrar a série'
);

select results_eq(
  $$select description, amount, recurrence_frequency, client_id is null
    from public.expenses where id = current_setting('test.first')::uuid$$,
  $$values ('Licença'::text, 100::numeric, 'monthly'::text, true)$$,
  'A ocorrência paga não é reescrita'
);

select results_eq(
  $$select recurrence_frequency, recurrence_active, recurrence_sequence, client_id is not null
    from public.expenses where id = current_setting('test.second')::uuid$$,
  $$values ('annual'::text, true, 2, true)$$,
  'A pendente passa a anual, no mesmo lugar da série, com o cliente'
);

select is(
  (select count(distinct recurrence_group_id)::integer from public.expenses),
  1,
  'Continua sendo uma série só'
);

select public.settle_expense_and_schedule_next(current_setting('test.second')::uuid);

select results_eq(
  $$select due_date, amount, recurrence_frequency from public.expenses where status = 'pending'$$,
  $$values (date '2027-02-28', 1000::numeric, 'annual'::text)$$,
  'Pagar agenda uma única próxima, um ano depois'
);

select is(
  public.update_pending_expense(
    current_setting('test.second')::uuid, 'Reescrita', 'software', 1, date '2026-02-28',
    'company', true, false
  ) ->> 'status',
  'not_pending',
  'Despesa paga não é editada'
);

select is(
  public.update_pending_expense(
    (select id from public.expenses where status = 'pending'), 'Licença anual', 'software', 1000,
    date '2027-02-28', 'company', true, false
  ) ->> 'status',
  'updated',
  'Sem frequência, a repetição é encerrada'
);

select is(
  (select count(*)::integer from public.expenses where recurrence_active),
  0,
  'Nenhuma ocorrência da série segue ativa'
);

select public.create_expense_with_recurrence(
  'Avulsa', 'software', 30, date '2026-03-10', 'variable', 'pending', null, null, false
);

select public.update_pending_expense(
  (select id from public.expenses where description = 'Avulsa'), 'Avulsa', 'software', 30,
  date '2026-03-10', 'company', true, false, null, null, null, null, false, 'monthly'
);

select results_eq(
  $$select recurrence_active, recurrence_sequence, recurrence_group_id is not null, expense_type
    from public.expenses where description = 'Avulsa'$$,
  $$values (true, 1, true, 'fixed'::text)$$,
  'Uma avulsa vira a primeira da própria série'
);

select set_config(
  'test.single', (select id::text from public.expenses where description = 'Avulsa'), true
);

select set_config('request.jwt.claim.sub', '91919191-9191-4191-8191-919191919192', true);
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Other Expense Edit', 'Other Workspace Expense Edit',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace vizinho'
);

select is(
  public.update_pending_expense(
    current_setting('test.single')::uuid, 'Invadida', 'software', 1, date '2026-03-10',
    'company', true, false
  ) ->> 'status',
  'not_found',
  'Outro workspace não alcança a despesa'
);

reset role;
select is(
  has_function_privilege(
    'anon',
    'public.update_pending_expense(uuid, text, text, numeric, date, text, boolean, boolean, text, text, uuid, uuid, boolean, text)',
    'execute'
  ),
  false,
  'Visitante anônimo não executa a edição'
);

select * from finish();
rollback;
