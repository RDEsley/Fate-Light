begin;

select plan(8);

insert into auth.users (id, email)
values
  ('94949494-9494-4494-8494-949494949491', 'suggestions@example.test'),
  ('94949494-9494-4494-8494-949494949492', 'suggestions-other@example.test');

select set_config('request.jwt.claim.sub', '94949494-9494-4494-8494-949494949491', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Suggestions', 'Workspace Suggestions',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces where created_by = '94949494-9494-4494-8494-949494949491'::uuid),
  true
);

select lives_ok(
  $$insert into public.expense_suggestion_dismissals (workspace_id, signature)
    values (current_setting('test.workspace')::uuid, ':recarga')$$,
  'Dispensa uma sugestão'
);

select throws_ok(
  $$insert into public.expense_suggestion_dismissals (workspace_id, signature)
    values (current_setting('test.workspace')::uuid, ':recarga')$$,
  '23505',
  null,
  'A mesma dispensa não se repete'
);

select throws_ok(
  $$delete from public.expense_suggestion_dismissals$$,
  '42501',
  null,
  'A tabela não aceita exclusão direta'
);

select set_config('request.jwt.claim.sub', '94949494-9494-4494-8494-949494949492', true);
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Other Suggestions', 'Other Workspace Suggestions',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace vizinho'
);

select is(
  (select count(*)::integer from public.expense_suggestion_dismissals),
  0,
  'Outro workspace não vê a dispensa'
);

select throws_ok(
  $$insert into public.expense_suggestion_dismissals (workspace_id, signature)
    values (current_setting('test.workspace')::uuid, ':invasao')$$,
  '42501',
  null,
  'Nem grava no workspace alheio'
);

select set_config('request.jwt.claim.sub', '94949494-9494-4494-8494-949494949491', true);
select public.reset_current_workspace_operational_data('EXCLUIR TUDO');

select is(
  (select count(*)::integer from public.expense_suggestion_dismissals),
  0,
  'Excluir tudo também limpa as dispensas'
);

select * from finish();
rollback;
