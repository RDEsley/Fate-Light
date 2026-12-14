begin;

select plan(26);

insert into auth.users (id, email)
values
  ('97979797-9797-4979-8979-979797979797', 'api-owner@example.test'),
  ('98989898-9898-4989-8989-989898989898', 'api-other@example.test');

-- Workspace B, só para o isolamento.
select set_config('request.jwt.claim.sub', '98989898-9898-4989-8989-989898989898', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select public.bootstrap_identity_workspace(
  'Outro dono', 'Outro workspace',
  array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
);
insert into public.api_keys (workspace_id, name, prefix, key_hash)
values (
  (select id from public.workspaces
    where created_by = '98989898-9898-4989-8989-989898989898'::uuid),
  'Chave do outro', 'flk_bbbbbbbb', repeat('b', 64)
);

-- Workspace A, com um cliente acompanhado pelo ciclo de cobrança (dia 14).
select set_config('request.jwt.claim.sub', '97979797-9797-4979-8979-979797979797', true);
select public.bootstrap_identity_workspace(
  'Dono API', 'Workspace API',
  array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
);
reset role;
select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '97979797-9797-4979-8979-979797979797'::uuid),
  true
);
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  '97979797-0001-4979-8979-979797979797', current_setting('test.workspace')::uuid,
  'company', 'Cliente Exemplo B', 'active'
);
set local role authenticated;

select lives_ok(
  $$insert into public.client_report_settings (workspace_id, client_id, report_key, cycle_start_day)
    values (
      current_setting('test.workspace')::uuid, '97979797-0001-4979-8979-979797979797'::uuid,
      'cliente-exemplo-b', 14
    )$$,
  'O dono configura o dia do ciclo de cobrança'
);

select throws_ok(
  $$update public.client_report_settings set cycle_start_day = 29$$,
  '23514',
  null,
  'Dia de ciclo vai de 1 a 28'
);

select is(
  (select (public.import_client_report(jsonb_build_object(
    'client_id', '97979797-0001-4979-8979-979797979797',
    'periods', jsonb_build_array(jsonb_build_object(
      'period_kind', 'cycle', 'period_start', '2026-10-14', 'period_end', '2026-11-13',
      'spend', 900, 'conversions', 30
    ))
  ))) ->> 'periods')::int,
  1,
  'Ciclo de 14/10 a 13/11 é aceito'
);

select throws_ok(
  $$select public.import_client_report(jsonb_build_object(
    'client_id', '97979797-0001-4979-8979-979797979797',
    'periods', jsonb_build_array(jsonb_build_object(
      'period_kind', 'cycle', 'period_start', '2026-10-15', 'period_end', '2026-11-14'
    ))
  ))$$,
  '23514',
  'report cycle does not match the client cycle day',
  'Ciclo que começa fora do dia do cliente é recusado'
);

select throws_ok(
  $$insert into public.client_report_metrics (
      workspace_id, client_id, period_kind, period_start, period_end
    ) values (
      current_setting('test.workspace')::uuid, '97979797-0001-4979-8979-979797979797'::uuid,
      'cycle', date '2026-11-14', date '2026-12-14'
    )$$,
  '23514',
  null,
  'Ciclo termina na véspera do mesmo dia no mês seguinte'
);

select lives_ok(
  $$insert into public.api_keys (workspace_id, name, prefix, key_hash)
    values (current_setting('test.workspace')::uuid, 'Agente', 'flk_aaaaaaaa', repeat('a', 64))$$,
  'O dono cria uma chave guardando só o hash'
);

select is(
  (select created_by from public.api_keys where prefix = 'flk_aaaaaaaa'),
  '97979797-9797-4979-8979-979797979797'::uuid,
  'A chave fica em nome de quem a criou'
);

select is(
  (select count(*)::int from public.api_keys),
  1,
  'O dono só enxerga as chaves do próprio workspace'
);

select ok(
  not has_column_privilege('authenticated', 'public.api_keys', 'key_hash', 'select')
    and not has_column_privilege('authenticated', 'public.api_keys', 'created_by', 'update')
    and not has_table_privilege('anon', 'public.api_keys', 'select'),
  'Hash da chave não é lido pela API nem a autoria muda'
);

select ok(
  not has_function_privilege('authenticated', 'public.api_import_client_report(text, jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.api_import_client_report(text, jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'public.api_list_report_clients(text)', 'execute')
    and not has_function_privilege(
      'authenticated', 'public.api_attach_report_document(text, uuid, text, bigint, text)', 'execute'
    )
    and has_function_privilege('service_role', 'public.api_import_client_report(text, jsonb)', 'execute'),
  'Só o servidor (service_role) chama as funções da API'
);

-- Daqui em diante, como a rota do servidor: sem sessão, só o hash da chave.
reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role service_role;

select is(
  (select public.api_list_report_clients(repeat('a', 64)) -> 0 ->> 'cycle_start_day')::int,
  14,
  'A listagem devolve o dia do ciclo do cliente'
);

select throws_ok(
  $$select public.api_list_report_clients(repeat('c', 64))$$,
  'FL401',
  null,
  'Chave desconhecida é recusada'
);

select is(
  (select public.api_import_client_report(repeat('a', 64), jsonb_build_object(
    'client_key', 'cliente-exemplo-b',
    'client_id', null,
    'periods', jsonb_build_array(jsonb_build_object(
      'period_kind', 'cycle', 'period_start', '2026-11-14', 'period_end', '2026-12-13',
      'spend', 950, 'conversions', 34
    )),
    'report', jsonb_build_object(
      'period_kind', 'cycle', 'period_start', '2026-11-14', 'period_end', '2026-12-13',
      'template', 'local_service', 'highlight', 'Primeiro texto'
    )
  )) ->> 'periods')::int,
  1,
  'A chave importa números e textos do ciclo no workspace dela'
);

-- Leituras de conferência como dono do banco; as chamadas da API seguem como service_role.
reset role;
select set_config(
  'test.report',
  (select id::text from public.client_reports where period_start = date '2026-11-14'),
  true
);
select is(
  (select created_by from public.client_reports where id = current_setting('test.report')::uuid),
  '97979797-9797-4979-8979-979797979797'::uuid,
  'O relatório criado pela API fica em nome do dono da chave'
);
set local role service_role;

select throws_ok(
  $$select public.api_import_client_report(repeat('a', 64), jsonb_build_object(
    'client_key', 'cliente-exemplo-b',
    'periods', jsonb_build_array(jsonb_build_object(
      'period_kind', 'cycle', 'period_start', '2026-11-09', 'period_end', '2026-12-08'
    ))
  ))$$,
  'FL409',
  null,
  'Ciclo fora do dia do cliente volta como erro próprio'
);

select throws_ok(
  $$select public.api_import_client_report(repeat('b', 64), jsonb_build_object(
    'client_key', 'cliente-exemplo-b',
    'client_id', '97979797-0001-4979-8979-979797979797',
    'periods', '[]'::jsonb
  ))$$,
  'FL404',
  null,
  'Chave de outro workspace não alcança o cliente, nem mandando o client_id'
);

select throws_ok(
  format(
    $$select public.api_report_document_target(repeat('b', 64), %L::uuid)$$,
    current_setting('test.report')::uuid
  ),
  'FL404',
  null,
  'Chave de outro workspace não anexa PDF ao relatório alheio'
);

select is(
  (select public.api_attach_report_document(
    repeat('a', 64),
    current_setting('test.report')::uuid,
    current_setting('test.workspace') || '/reports/'
      || current_setting('test.report')::uuid
      || '/arquivo/relatorio-v1.pdf',
    2048,
    repeat('d', 64)
  ) ->> 'version')::int,
  1,
  'O PDF enviado pela API vira a versão 1'
);

select throws_ok(
  format(
    $$select public.api_attach_report_document(repeat('a', 64), %L::uuid, 'outro/caminho.pdf', 10, repeat('d', 64))$$,
    current_setting('test.report')::uuid
  ),
  'FL422',
  null,
  'Caminho fora da pasta do relatório é recusado'
);

-- Relatório enviado: a API atualiza números, mas não os textos.
reset role;
update public.client_reports set status = 'sent', sent_on = date '2026-12-15'
where period_start = date '2026-11-14';
select set_config('request.jwt.claim.sub', '', true);
set local role service_role;

select is(
  (select (public.api_import_client_report(repeat('a', 64), jsonb_build_object(
    'client_key', 'cliente-exemplo-b',
    'periods', '[]'::jsonb,
    'report', jsonb_build_object(
      'period_kind', 'cycle', 'period_start', '2026-11-14', 'period_end', '2026-12-13',
      'template', 'local_service', 'highlight', 'Texto trocado'
    )
  )) ->> 'report_locked')::boolean),
  true,
  'A API avisa que o relatório enviado está travado'
);

reset role;
select is(
  (select highlight from public.client_reports where id = current_setting('test.report')::uuid),
  'Primeiro texto'::text,
  'Relatório enviado não tem o texto trocado pela API'
);

-- Limite por hora: a 61ª chamada da hora é recusada.
reset role;
select ok(
  (select last_used_at is not null from public.api_keys where prefix = 'flk_aaaaaaaa'),
  'O uso da chave fica registrado'
);
insert into private.api_key_usage (key_id, window_start, calls)
values (
  (select id from public.api_keys where prefix = 'flk_bbbbbbbb'),
  date_trunc('hour', statement_timestamp()),
  60
);
set local role service_role;
select throws_ok(
  $$select public.api_list_report_clients(repeat('b', 64))$$,
  'FL429',
  null,
  'Passou de 60 chamadas na hora, a chave espera a próxima hora'
);

-- Revogação: definitiva e imediata.
reset role;
select set_config('request.jwt.claim.sub', '97979797-9797-4979-8979-979797979797', true);
set local role authenticated;
select lives_ok(
  $$update public.api_keys set revoked_at = statement_timestamp() where prefix = 'flk_aaaaaaaa'$$,
  'O dono revoga a chave'
);

select throws_ok(
  $$update public.api_keys set revoked_at = null where prefix = 'flk_aaaaaaaa'$$,
  '23514',
  'revoked api key cannot be restored',
  'Chave revogada não volta'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role service_role;
select throws_ok(
  $$select public.api_list_report_clients(repeat('a', 64))$$,
  'FL401',
  null,
  'Chave revogada para de funcionar'
);

select * from finish();
rollback;
