begin;

select plan(8);

insert into auth.users (id, email)
values
  ('86868686-8686-4868-8868-868686868686', 'paid-expense@example.test'),
  ('86868686-8686-4868-8868-000000000002', 'paid-expense-other@example.test');

select set_config('request.jwt.claim.sub', '86868686-8686-4868-8868-868686868686', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Paid Expense', 'Workspace Paid Expense',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '86868686-8686-4868-8868-868686868686'::uuid),
  true
);

reset role;
insert into public.expenses (
  id, workspace_id, description, category, amount, due_date, status, expense_type
) values
  (
    '86868686-00aa-4868-8868-868686868686',
    current_setting('test.workspace')::uuid,
    'Hospedagem', 'software', 120, date '2026-02-10', 'pending', 'variable'
  ),
  (
    '86868686-00bb-4868-8868-868686868686',
    current_setting('test.workspace')::uuid,
    'Ainda pendente', 'software', 80, date '2026-02-20', 'pending', 'variable'
  );

select set_config('request.jwt.claim.sub', '86868686-8686-4868-8868-868686868686', true);
set local role authenticated;

select lives_ok(
  $$select public.settle_expense_and_schedule_next(
      '86868686-00aa-4868-8868-868686868686'::uuid, date '2026-02-12', 'Pix'
    )$$,
  'Paga a despesa numa data errada'
);

select lives_ok(
  $$select public.correct_expense_payment_date(
      '86868686-00aa-4868-8868-868686868686'::uuid, date '2026-02-09'
    )$$,
  'Corrige a data do pagamento'
);

select results_eq(
  $$select (paid_at at time zone 'UTC')::date, status, payment_method, amount::text, due_date
    from public.expenses where id = '86868686-00aa-4868-8868-868686868686'::uuid$$,
  $$values (date '2026-02-09', 'paid'::text, 'Pix'::text, '120.00'::text, date '2026-02-10')$$,
  'Só a data do pagamento muda: valor, forma e vencimento continuam'
);

select throws_ok(
  $$select public.correct_expense_payment_date(
      '86868686-00aa-4868-8868-868686868686'::uuid, current_date + 5
    )$$,
  '23514',
  'payment date cannot be in the future',
  'Recusa data de pagamento no futuro'
);

select throws_ok(
  $$select public.correct_expense_payment_date(
      '86868686-00bb-4868-8868-868686868686'::uuid, date '2026-02-09'
    )$$,
  '42501',
  'paid workspace expense required',
  'Despesa pendente é paga pela baixa, não por esta correção'
);

select throws_ok(
  $$update public.expenses set paid_at = now() - interval '3 days'
    where id = '86868686-00aa-4868-8868-868686868686'::uuid$$,
  '42501',
  null,
  'A escrita direta pela API continua travada'
);

select set_config('request.jwt.claim.sub', '86868686-8686-4868-8868-000000000002', true);

select throws_ok(
  $$select public.correct_expense_payment_date(
      '86868686-00aa-4868-8868-868686868686'::uuid, date '2026-02-08'
    )$$,
  '42501',
  'paid workspace expense required',
  'Outra conta não corrige despesa de um workspace alheio'
);

select * from finish();
rollback;
