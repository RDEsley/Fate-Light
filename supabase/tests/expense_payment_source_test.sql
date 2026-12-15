begin;

select plan(13);

insert into auth.users (id, email)
values ('d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4', 'payment-source@example.test');

select set_config('request.jwt.claim.sub', 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Payment Source', 'Workspace Payment Source',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4'::uuid),
  true
);

select results_eq(
  $$select public.create_expense_with_recurrence(
    'Internet', 'other', 100, date '2026-01-10', 'fixed', 'pending',
    null, null, true, null, 'company'
  ) ->> 'status'$$,
  $$values ('created'::text)$$,
  'Cria a série da empresa'
);

select throws_ok(
  $$select public.settle_expense_and_schedule_next(
    (select id from public.expenses
      where workspace_id = current_setting('test.workspace')::uuid
        and description = 'Internet' and recurrence_sequence = 1),
    date '2026-01-10', 'Pix', false
  )$$,
  '23514',
  'outside payment needs a source',
  'Pagar por fora exige dizer de onde veio o dinheiro'
);

select results_eq(
  $$select public.settle_expense_and_schedule_next(
    (select id from public.expenses
      where workspace_id = current_setting('test.workspace')::uuid
        and description = 'Internet' and recurrence_sequence = 1),
    date '2026-01-10', 'Pix', false, null, 'personal', 'ignorado'
  ) ->> 'status'$$,
  $$values ('settled'::text)$$,
  'Paga por fora, com dinheiro pessoal'
);

select results_eq(
  $$select recurrence_sequence, status, paid_by_company, outside_source, outside_payer
    from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid and description = 'Internet'
    order by recurrence_sequence$$,
  $$values
    (1, 'paid'::text, false, 'personal'::text, null::text),
    (2, 'pending', false, null, null)$$,
  'A ocorrência seguinte herda "por fora", sem herdar a origem; pessoal não guarda nome'
);

select throws_ok(
  $$select public.settle_expense_and_schedule_next(
    (select id from public.expenses
      where workspace_id = current_setting('test.workspace')::uuid
        and description = 'Internet' and recurrence_sequence = 2),
    date '2026-02-10', 'Pix', null, 100, 'loan', 'Banco'
  )$$,
  '23514',
  'company amount must be between zero and the expense amount',
  'A parte da empresa fica entre zero e o valor'
);

select throws_ok(
  $$select public.settle_expense_and_schedule_next(
    (select id from public.expenses
      where workspace_id = current_setting('test.workspace')::uuid
        and description = 'Internet' and recurrence_sequence = 2),
    date '2026-02-10', 'Pix', null, 70, 'loan', ' '
  )$$,
  '23514',
  'loan or third party payment needs who paid',
  'Empréstimo exige dizer de quem'
);

select results_eq(
  $$select public.settle_expense_and_schedule_next(
    (select id from public.expenses
      where workspace_id = current_setting('test.workspace')::uuid
        and description = 'Internet' and recurrence_sequence = 2),
    date '2026-02-10', 'Pix', null, 70, 'loan', '  João  '
  ) ->> 'status'$$,
  $$values ('settled'::text)$$,
  'Divide: 70 da empresa e 30 emprestados'
);

select results_eq(
  $$select paid_by_company, company_paid_amount, outside_source, outside_payer
    from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Internet' and recurrence_sequence = 2$$,
  $$values (false, 70.00::numeric(12, 2), 'loan'::text, 'João'::text)$$,
  'Guarda a divisão, a origem e quem emprestou'
);

select results_eq(
  $$select paid_by_company, company_paid_amount from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Internet' and recurrence_sequence = 3$$,
  $$values (false, null::numeric(12, 2))$$,
  'A divisão não muda a marca: a seguinte segue a série (por fora), sem divisão'
);

select results_eq(
  $$select public.settle_expense_and_schedule_next(
    (select id from public.expenses
      where workspace_id = current_setting('test.workspace')::uuid
        and description = 'Internet' and recurrence_sequence = 3),
    date '2026-03-10'
  ) ->> 'status'$$,
  $$values ('settled'::text)$$,
  'Sem escolha na baixa, a despesa mantém o que já dizia (app anterior)'
);

select results_eq(
  $$select expenses_paid::numeric(12, 2) from public.dashboard_financial_summary(
    current_setting('test.workspace')::uuid, date '2026-01-01', date '2026-03-31',
    date '2026-03-31', date '2026-04-01', date '2026-04-08', date '2026-05-01'
  )$$,
  $$values (70::numeric(12, 2))$$,
  'Painel soma só o que saiu da conta da empresa: 0 + 70 + 0 (a série segue por fora)'
);

select throws_ok(
  $$update public.expenses set company_paid_amount = 10
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Internet' and recurrence_sequence = 4$$,
  '42501',
  null,
  'A divisão só é gravada pela baixa'
);

select * from finish();
rollback;
