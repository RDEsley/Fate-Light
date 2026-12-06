begin;

select plan(13);

insert into auth.users (id, email)
values
  ('94949494-9494-4949-8949-949494949494', 'contracts-owner@example.test'),
  ('93939393-9393-4939-8939-939393939393', 'contracts-other@example.test');

-- Outro workspace, para conferir o isolamento.
select set_config('request.jwt.claim.sub', '93939393-9393-4939-8939-939393939393', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select public.bootstrap_identity_workspace(
  'Outro dono', 'Outro workspace',
  array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
);

reset role;
select set_config('request.jwt.claim.sub', '94949494-9494-4949-8949-949494949494', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Contratos', 'Workspace Contratos',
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

reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values
  ('94949494-0001-4949-8949-949494949494', current_setting('test.workspace')::uuid,
    'company', 'Cliente com contrato', 'active'),
  ('94949494-0002-4949-8949-949494949494', current_setting('test.workspace')::uuid,
    'company', 'Cliente de destino', 'active');
insert into public.manual_alerts (id, workspace_id, title, due_on, severity, client_id)
values (
  '94949494-0003-4949-8949-949494949494', current_setting('test.workspace')::uuid,
  'Contrato termina em breve', current_date + 335, 'warning',
  '94949494-0001-4949-8949-949494949494'
);
set local role authenticated;

select lives_ok(
  $$insert into public.client_contracts (
      workspace_id, client_id, title, starts_on, ends_on, minimum_term, termination_fee,
      auto_renews, reminder_alert_id, document_path, document_mime, document_size
    ) values (
      current_setting('test.workspace')::uuid,
      '94949494-0001-4949-8949-949494949494'::uuid,
      'Gestão de tráfego', current_date, current_date + 365, '6 meses', '1 mensalidade',
      true, '94949494-0003-4949-8949-949494949494'::uuid,
      current_setting('test.workspace') || '/contracts/contrato.pdf', 'application/pdf', 1024
    )$$,
  'O dono cria um contrato com anexo e lembrete'
);

select throws_ok(
  $$insert into public.client_contracts (workspace_id, client_id, starts_on, ends_on)
    values (
      current_setting('test.workspace')::uuid,
      '94949494-0001-4949-8949-949494949494'::uuid,
      current_date, current_date - 1
    )$$,
  '23514',
  null,
  'Fim antes do início é recusado'
);

select throws_ok(
  $$insert into public.client_contracts (
      workspace_id, client_id, starts_on, document_path, document_mime, document_size
    ) values (
      current_setting('test.workspace')::uuid,
      '94949494-0001-4949-8949-949494949494'::uuid,
      current_date, 'outro-workspace/contracts/x.pdf', 'application/pdf', 10
    )$$,
  '23514',
  null,
  'Anexo fora da pasta do workspace é recusado'
);

select throws_ok(
  $$insert into public.client_contracts (workspace_id, client_id, starts_on, reminder_alert_id)
    values (
      current_setting('test.workspace')::uuid,
      '94949494-0001-4949-8949-949494949494'::uuid,
      current_date, gen_random_uuid()
    )$$,
  '23503',
  null,
  'Lembrete precisa existir no mesmo workspace'
);

select is(
  (select public.delete_client_record('94949494-0001-4949-8949-949494949494'::uuid)),
  'blocked'::text,
  'Cliente com contrato não é excluído: só arquivado'
);

-- O outro dono não enxerga nem altera o contrato.
select set_config('request.jwt.claim.sub', '93939393-9393-4939-8939-939393939393', true);
select is(
  (select count(*)::int from public.client_contracts),
  0,
  'Outro workspace não enxerga o contrato'
);
update public.client_contracts set title = 'Invadido';
select set_config('request.jwt.claim.sub', '94949494-9494-4949-8949-949494949494', true);
select is(
  (select title from public.client_contracts
    where client_id = '94949494-0001-4949-8949-949494949494'::uuid),
  'Gestão de tráfego'::text,
  'Outro workspace não altera o contrato'
);

reset role;
delete from public.manual_alerts where id = '94949494-0003-4949-8949-949494949494'::uuid;
set local role authenticated;

select is(
  (select reminder_alert_id from public.client_contracts
    where client_id = '94949494-0001-4949-8949-949494949494'::uuid),
  null::uuid,
  'Excluir o lembrete só desliga o vínculo; o contrato fica'
);

select lives_ok(
  $$select public.transfer_client_data(
      '94949494-0001-4949-8949-949494949494'::uuid,
      '94949494-0002-4949-8949-949494949494'::uuid,
      'TRANSFERIR'
    )$$,
  'A transferência de dados roda com contrato no cliente de origem'
);

select is(
  (select count(*)::int from public.client_contracts
    where client_id = '94949494-0002-4949-8949-949494949494'::uuid),
  1,
  'O contrato vai para o cliente de destino'
);

select is(
  (select public.reset_current_workspace_operational_data_with_documents('EXCLUIR TUDO')),
  array[current_setting('test.workspace') || '/contracts/contrato.pdf']::text[],
  '"EXCLUIR TUDO" devolve o anexo do contrato para limpeza do Storage'
);

select is(
  (select count(*)::int from public.client_contracts),
  0,
  '"EXCLUIR TUDO" apaga os contratos'
);

select * from finish();
rollback;
