begin;

select plan(6);

insert into auth.users (id, email)
values ('96969696-9696-4969-8969-969696969696', 'expense-frequency@example.test');

select set_config('request.jwt.claim.sub', '96969696-9696-4969-8969-969696969696', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Expense Frequency', 'Workspace Expense Frequency',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '96969696-9696-4969-8969-969696969696'::uuid),
  true
);

select results_eq(
  $$select public.create_expense_with_recurrence(
    'Domínio anual', 'other', 60.00, date '2026-03-31', 'fixed', 'paid',
    null, null, true, null, 'company', null, false, 'annual'
  ) ->> 'next_due_date'$$,
  $$values ('2027-03-31'::text)$$,
  'Despesa anual já paga agenda a próxima para o ano seguinte'
);

select results_eq(
  $$select public.create_expense_with_recurrence(
    'Seguro trimestral', 'other', 300.00, date '2026-01-31', 'fixed', 'pending',
    null, null, true, null, 'company', null, false, 'quarterly'
  ) ->> 'status'$$,
  $$values ('created'::text)$$,
  'Cria série trimestral pendente'
);

select public.settle_expense_and_schedule_next(
  (select id from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Seguro trimestral' and recurrence_sequence = 1),
  date '2026-01-31'
);

select results_eq(
  $$select due_date, recurrence_frequency from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Seguro trimestral' and recurrence_sequence = 2$$,
  $$values (date '2026-04-30', 'quarterly'::text)$$,
  'Pagar a trimestral cria a próxima três meses depois, no último dia do mês curto'
);

select results_eq(
  $$select recurrence_frequency from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Domínio anual'
    order by recurrence_sequence limit 1$$,
  $$values ('annual'::text)$$,
  'A série guarda a frequência escolhida'
);

select throws_ok(
  $$select public.create_expense_with_recurrence(
    'Semanal', 'other', 10.00, date '2026-01-10', 'fixed', 'pending',
    null, null, true, null, 'company', null, false, 'weekly'
  )$$,
  '23514',
  null,
  'Frequência fora da lista é recusada'
);

select * from finish();
rollback;
