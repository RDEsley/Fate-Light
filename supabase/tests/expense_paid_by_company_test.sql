begin;

select plan(5);

insert into auth.users (id, email)
values ('95959595-9595-4959-8959-959595959595', 'paid-by-company@example.test');

select set_config('request.jwt.claim.sub', '95959595-9595-4959-8959-959595959595', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Paid By Company', 'Workspace Paid By Company',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '95959595-9595-4959-8959-959595959595'::uuid),
  true
);

select throws_ok(
  $$insert into public.expenses (
      workspace_id, description, category, amount, due_date, status, expense_type,
      expense_scope, paid_by_company
    ) values (
      current_setting('test.workspace')::uuid, 'Aluguel', 'other', 10, date '2026-01-10',
      'pending', 'variable', 'company', true
    )$$,
  '23514',
  null,
  'Só despesa pessoal pode ser marcada como paga pela empresa'
);

select results_eq(
  $$select public.create_expense_with_recurrence(
    'Assinatura pessoal', 'other', 4.50, date '2026-01-09', 'fixed', 'pending',
    null, null, true, null, 'personal'
  ) ->> 'status'$$,
  $$values ('created'::text)$$,
  'Cria a série pessoal'
);

select lives_ok(
  $$update public.expenses set paid_by_company = true
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Assinatura pessoal'$$,
  'O dono marca a despesa pessoal como paga pela empresa'
);

select public.settle_expense_and_schedule_next(
  (select id from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Assinatura pessoal' and recurrence_sequence = 1),
  date '2026-01-09'
);

select results_eq(
  $$select expense_scope, paid_by_company from public.expenses
    where workspace_id = current_setting('test.workspace')::uuid
      and description = 'Assinatura pessoal' and recurrence_sequence = 2$$,
  $$values ('personal'::text, true)$$,
  'A ocorrência seguinte herda a marca'
);

select * from finish();
rollback;
