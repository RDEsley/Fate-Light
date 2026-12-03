begin;

select plan(10);

insert into auth.users (id, email)
values
  ('7e7e7e7e-7e7e-47e7-87e7-7e7e7e7e7e7e', 'convert-a@example.test'),
  ('7f7f7f7f-7f7f-47f7-87f7-7f7f7f7f7f7f', 'convert-b@example.test');

select set_config('request.jwt.claim.sub', '7e7e7e7e-7e7e-47e7-87e7-7e7e7e7e7e7e', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
      'Owner Conversão', 'Workspace Conversão',
      (select array_agg(id order by document_type) from public.legal_documents where status = 'published' and is_required)
    )$$,
  'Cria o workspace A'
);
select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '7e7e7e7e-7e7e-47e7-87e7-7e7e7e7e7e7e'::uuid),
  true
);

insert into public.manual_alerts (workspace_id, title, notes, due_on, severity, recurrence)
values
  (current_setting('test.workspace')::uuid, 'Fatura Nubank', 'Cartão', current_date + 3,
    'warning', 'monthly');

select results_eq(
  $$select public.convert_manual_alert_to_expense(
      (select id from public.manual_alerts where title = 'Fatura Nubank'),
      'Fatura Nubank', 'other', 250, current_date + 3, 'fixed', 'pending',
      null, 'Cartão', true, null
    ) ->> 'status'$$,
  array['converted'],
  'Transforma o lembrete em despesa'
);
select results_eq(
  $$select description, amount, recurrence_active, notes from public.expenses$$,
  $$values ('Fatura Nubank'::text, 250::numeric(15,2), true, 'Cartão'::text)$$,
  'A despesa nasce com os dados e a recorrência mensal pedidos'
);
select is(
  (select count(*)::integer from public.manual_alerts where title = 'Fatura Nubank'),
  0,
  'O lembrete sai junto: não sobram os dois'
);

-- Falha na despesa desfaz tudo: o lembrete continua.
insert into public.manual_alerts (workspace_id, title, due_on, severity)
values (current_setting('test.workspace')::uuid, 'Recarga', current_date + 5, 'warning');
select throws_ok(
  $$select public.convert_manual_alert_to_expense(
      (select id from public.manual_alerts where title = 'Recarga'),
      'Recarga', 'other', 30, current_date + 5, 'variable', 'pending',
      null, null, true, null
    )$$,
  '23514',
  null,
  'Despesa variável não repete: a conversão é recusada'
);
select is(
  (select count(*)::integer from public.manual_alerts where title = 'Recarga'),
  1,
  'A recusa preserva o lembrete'
);
select throws_ok(
  $$select public.convert_manual_alert_to_expense(
      (select id from public.manual_alerts where title = 'Recarga'),
      'Recarga', 'other', 30, current_date + 30, 'variable', 'paid',
      null, null, false, null
    )$$,
  '23514',
  null,
  'Despesa paga com data futura é recusada'
);
select set_config(
  'test.alert', (select id::text from public.manual_alerts where title = 'Recarga'), true
);
select set_config(
  'test.alert_state', (select state from public.manual_alerts where title = 'Recarga'), true
);
reset role;

-- Outro workspace não converte o lembrete do A.
select set_config('request.jwt.claim.sub', '7f7f7f7f-7f7f-47f7-87f7-7f7f7f7f7f7f', true);
set local role authenticated;
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
      'Owner B', 'Workspace B',
      (select array_agg(id order by document_type) from public.legal_documents where status = 'published' and is_required)
    )$$,
  'Cria o workspace B'
);
-- Id de outro workspace responde como inexistente: não revela que o lembrete existe.
select results_eq(
  $$select public.convert_manual_alert_to_expense(
      current_setting('test.alert')::uuid, 'Recarga', 'other', 30, current_date, 'variable',
      'pending') ->> 'status'$$,
  $$values ('not_found'::text)$$,
  'Dono de outro workspace não converte o lembrete'
);
reset role;

select results_eq(
  $$select state = current_setting('test.alert_state')
    from public.manual_alerts where id = current_setting('test.alert')::uuid$$,
  $$values (true)$$,
  'O lembrete do outro workspace continua como estava'
);

select * from finish();
rollback;
