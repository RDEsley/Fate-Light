begin;

select plan(8);

insert into auth.users (id, email)
values ('93939393-9393-4939-8939-939393939393', 'expense-method@example.test');

select set_config('request.jwt.claim.sub', '93939393-9393-4939-8939-939393939393', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Expense Method', 'Workspace Expense Method',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '93939393-9393-4939-8939-939393939393'::uuid),
  true
);

select results_eq(
  $$select public.create_expense_with_recurrence(
    'Ferramenta mensal', 'tools', 120.00, date '2026-02-10',
    'fixed', 'pending', null, null, true
  ) ->> 'status'$$,
  $$values ('created'::text)$$,
  'Cria despesa mensal pendente'
);

select results_eq(
  $$select public.settle_expense_and_schedule_next(
      (select id from public.expenses
        where workspace_id = current_setting('test.workspace')::uuid
          and description = 'Ferramenta mensal' and status = 'pending'),
      date '2026-02-09',
      '  Cartão  '
    ) ->> 'status'$$,
  $$values ('settled'::text)$$,
  'Paga a despesa informando a forma de pagamento'
);

select results_eq(
  $$select payment_method from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Ferramenta mensal' and status = 'paid'$$,
  $$values ('Cartão'::text)$$,
  'Grava a forma sem espaços nas bordas'
);

select results_eq(
  $$select count(*)::int from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Ferramenta mensal' and status = 'pending'
      and payment_method is null$$,
  $$values (1)$$,
  'A próxima ocorrência nasce sem forma de pagamento'
);

select throws_ok(
  $$select public.settle_expense_and_schedule_next(
      (select id from public.expenses
        where workspace_id = current_setting('test.workspace')::uuid
          and description = 'Ferramenta mensal' and status = 'pending'),
      null,
      'x'
    )$$,
  '23514',
  'payment method must have 2 to 80 characters',
  'Recusa forma de pagamento curta demais'
);

-- A chamada antiga, só com id e data, continua aceita pelo app já publicado.
select results_eq(
  $$select public.settle_expense_and_schedule_next(
      (select id from public.expenses
        where workspace_id = current_setting('test.workspace')::uuid
          and description = 'Ferramenta mensal' and status = 'pending'),
      date '2026-03-09'
    ) ->> 'status'$$,
  $$values ('settled'::text)$$,
  'A baixa sem forma de pagamento continua funcionando'
);

select throws_ok(
  $$update public.expenses set payment_method = 'Pix'
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Ferramenta mensal' and status = 'paid'$$,
  '42501',
  null,
  'A forma de pagamento de despesa paga não é reescrita pelo cliente'
);

select * from finish();
rollback;
