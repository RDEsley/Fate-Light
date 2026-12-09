begin;

select plan(11);

insert into auth.users (id, email)
values ('94949494-9494-4949-8949-949494949494', 'expense-scope@example.test');

select set_config('request.jwt.claim.sub', '94949494-9494-4949-8949-949494949494', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Expense Scope', 'Workspace Expense Scope',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '94949494-9494-4949-8949-949494949494'::uuid),
  true
);

select throws_ok(
  $$insert into public.expenses (
      workspace_id, description, category, amount, due_date, status, expense_type, expense_scope
    ) values (
      current_setting('test.workspace')::uuid, 'Sem pagador', 'other', 10, date '2026-01-10',
      'pending', 'variable', 'third_party'
    )$$,
  '23514',
  null,
  'Repasse de terceiro exige quem reembolsa'
);

select results_eq(
  $$select public.create_expense_with_recurrence(
    'Consórcio', 'other', 500.00, date '2026-01-10', 'fixed', 'pending',
    null, null, true, null, 'third_party', 'Pessoa Exemplo', true
  ) ->> 'status'$$,
  $$values ('created'::text)$$,
  'Cria repasse mensal em débito automático'
);

select results_eq(
  $$select public.create_expense_with_recurrence(
    'Aluguel', 'other', 900.00, date '2026-01-10', 'fixed', 'pending'
  ) ->> 'status'$$,
  $$values ('created'::text)$$,
  'A chamada antiga continua valendo, como custo da empresa'
);

select throws_ok(
  $$select public.settle_due_auto_expenses()$$,
  '42501',
  null,
  'O usuário não dispara a baixa automática'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);

select cmp_ok(
  public.settle_due_auto_expenses(),
  '>=',
  1,
  'O agendador dá baixa no que venceu'
);

select results_eq(
  $$select status, payment_method, (paid_at at time zone 'UTC')::date from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Consórcio' and recurrence_sequence = 1$$,
  $$values ('paid'::text, 'Débito automático'::text, date '2026-01-10')$$,
  'A baixa usa o dia do vencimento'
);

select results_eq(
  $$select expense_scope, reimbursed_by, auto_pay, status from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Consórcio' and recurrence_sequence = 2$$,
  $$values ('third_party'::text, 'Pessoa Exemplo'::text, true, 'pending'::text)$$,
  'A próxima ocorrência herda natureza, pagador e débito automático'
);

select results_eq(
  $$select status from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid and description = 'Aluguel'$$,
  $$values ('pending'::text)$$,
  'Despesa sem débito automático continua pendente'
);

select results_eq(
  $$select count(*)::int from public.activity_events
    where workspace_id = current_setting('test.workspace')::uuid
      and action = 'expense.auto_paid'$$,
  $$values (1)$$,
  'A baixa automática aparece no histórico'
);

select set_config('request.jwt.claim.sub', '94949494-9494-4949-8949-949494949494', true);
set local role authenticated;

select results_eq(
  $$select expenses_paid::numeric(12, 2) from public.dashboard_financial_summary(
    current_setting('test.workspace')::uuid, date '2026-01-01', date '2026-01-31',
    date '2026-01-31', date '2026-02-01', date '2026-02-08', date '2026-03-01'
  )$$,
  $$values (500::numeric(12, 2))$$,
  'Repasse que saiu da conta da empresa entra nas despesas pagas (ADR-0037)'
);

select * from finish();
rollback;
