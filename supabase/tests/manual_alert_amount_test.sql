begin;

select plan(5);

insert into auth.users (id, email)
values
  ('93939393-9393-4393-8393-939393939391', 'alert-amount@example.test'),
  ('93939393-9393-4393-8393-939393939392', 'alert-amount-other@example.test');

select set_config('request.jwt.claim.sub', '93939393-9393-4393-8393-939393939391', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Alert Amount', 'Workspace Alert Amount',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces where created_by = '93939393-9393-4393-8393-939393939391'::uuid),
  true
);

insert into public.manual_alerts (workspace_id, title, due_on, severity, recurrence, recurrence_anchor_on, amount)
values (
  current_setting('test.workspace')::uuid, 'Cobrar reembolso', date '2027-01-10', 'warning',
  'monthly', date '2027-01-10', 1609.60
);

select throws_ok(
  $$update public.manual_alerts set amount = 0$$,
  '23514',
  null,
  'Valor zero não é valor'
);

select is(
  public.resolve_manual_alert((select id from public.manual_alerts), date '2027-02-10'),
  'repeated',
  'Resolver repete o lembrete'
);

select results_eq(
  $$select due_on, amount from public.manual_alerts where state = 'open'$$,
  $$values (date '2027-02-10', 1609.60::numeric)$$,
  'A próxima ocorrência herda o valor'
);

select is(
  (select count(*)::integer from public.charges) + (select count(*)::integer from public.expenses),
  0,
  'O valor do lembrete não vira lançamento'
);

select * from finish();
rollback;
