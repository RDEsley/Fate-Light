begin;

select plan(24);

insert into auth.users (id, email)
values
  ('95959595-9595-4959-8959-959595959595', 'reports-owner@example.test'),
  ('96969696-9696-4969-8969-969696969696', 'reports-other@example.test');

-- Outro workspace, para conferir o isolamento.
select set_config('request.jwt.claim.sub', '96969696-9696-4969-8969-969696969696', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select public.bootstrap_identity_workspace(
  'Outro dono', 'Outro workspace',
  array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
);

reset role;
select set_config(
  'test.other_workspace',
  (select id::text from public.workspaces
    where created_by = '96969696-9696-4969-8969-969696969696'::uuid),
  true
);
select set_config('request.jwt.claim.sub', '95959595-9595-4959-8959-959595959595', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Relatórios', 'Workspace Relatórios',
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

reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  '95959595-0001-4959-8959-959595959595', current_setting('test.workspace')::uuid,
  'company', 'Dedetizadora Exemplo', 'active'
);
set local role authenticated;

select lives_ok(
  $$insert into public.client_report_settings (
      workspace_id, client_id, report_key, template, reminder_frequency, reminder_anchor,
      reminder_lead_days, reminder_active_from
    ) values (
      current_setting('test.workspace')::uuid,
      '95959595-0001-4959-8959-959595959595'::uuid,
      'dedetizadora-exemplo', 'local_service', 'monthly', 'billing', 1, date '2026-11-01'
    )$$,
  'O dono configura código, modelo e lembrete mensal pelo vencimento'
);

select throws_ok(
  $$update public.client_report_settings set report_key = 'Código Com Espaço'$$,
  '23514',
  null,
  'Código de importação só aceita minúsculas, dígitos e hífen'
);

select throws_ok(
  $$update public.client_report_settings
    set reminder_frequency = 'weekly', reminder_anchor = 'billing'$$,
  '23514',
  null,
  'Lembrete semanal não aceita âncora no vencimento'
);

select is(
  (select (public.import_client_report(jsonb_build_object(
    'client_id', '95959595-0001-4959-8959-959595959595',
    'periods', jsonb_build_array(
      jsonb_build_object(
        'period_kind', 'month', 'period_start', '2026-10-01', 'period_end', '2026-10-31',
        'spend', 1500.5, 'clicks', 900, 'impressions', 20000, 'conversions', 60,
        'breakdowns', jsonb_build_object('channels', jsonb_build_array(
          jsonb_build_object('label', 'WhatsApp', 'value', 40)
        ))
      ),
      jsonb_build_object(
        'period_kind', 'month', 'period_start', '2026-11-01', 'period_end', '2026-11-30',
        'spend', 1600, 'clicks', 950, 'impressions', 21000, 'conversions', 72
      )
    ),
    'baseline', jsonb_build_object(
      'period_start', '2026-07-01', 'period_end', '2026-09-30', 'spend', 1400,
      'conversions', 30
    ),
    'report', jsonb_build_object(
      'period_kind', 'month', 'period_start', '2026-11-01', 'period_end', '2026-11-30',
      'template', 'local_service', 'highlight', 'Mais contatos com o mesmo investimento.',
      'actions', jsonb_build_array(jsonb_build_object(
        'front', 'Google Ads', 'action', 'Palavras negativas', 'result', 'Menos cliques ruins'
      )),
      'next_steps', jsonb_build_array('Testar anúncio de dedetização de cupim')
    )
  ))) ->> 'periods')::int,
  2,
  'A importação grava os meses, a linha de base e o rascunho de uma vez'
);

select is(
  (select count(*)::int from public.client_report_metrics where period_kind = 'baseline'),
  1,
  'A linha de base fica marcada como tal'
);

select throws_ok(
  $$insert into public.client_report_metrics (
      workspace_id, client_id, period_kind, period_start, period_end
    ) values (
      current_setting('test.workspace')::uuid,
      '95959595-0001-4959-8959-959595959595'::uuid,
      'month', date '2026-12-02', date '2026-12-31'
    )$$,
  '23514',
  null,
  'Mês precisa começar no dia 1 e terminar no último dia'
);

select is(
  (select (public.import_client_report(jsonb_build_object(
    'client_id', '95959595-0001-4959-8959-959595959595',
    'periods', jsonb_build_array(jsonb_build_object(
      'period_kind', 'month', 'period_start', '2026-11-01', 'period_end', '2026-11-30',
      'spend', 1650, 'conversions', 75
    ))
  ))) ->> 'periods')::int,
  1,
  'Reimportar um mês atualiza os números'
);

select is(
  (select count(*)::int from public.client_report_metrics where period_kind = 'month'),
  2,
  'Reimportar não duplica o período'
);

select throws_ok(
  $$update public.client_reports set status = 'sent'$$,
  '23514',
  null,
  'Enviado exige a data de envio'
);

select lives_ok(
  $$update public.client_reports set status = 'sent', sent_on = date '2026-12-09'$$,
  'Marcar como enviado com a data'
);

select is(
  (select (public.import_client_report(jsonb_build_object(
    'client_id', '95959595-0001-4959-8959-959595959595',
    'periods', '[]'::jsonb,
    'report', jsonb_build_object(
      'period_kind', 'month', 'period_start', '2026-11-01', 'period_end', '2026-11-30',
      'template', 'local_service', 'highlight', 'Texto novo'
    )
  ))) ->> 'report_locked')::boolean,
  true,
  'Reimportação avisa que o relatório enviado está travado'
);

select is(
  (select highlight from public.client_reports),
  'Mais contatos com o mesmo investimento.'::text,
  'Relatório enviado não é sobrescrito pela importação'
);

delete from public.client_reports;
select is(
  (select count(*)::int from public.client_reports),
  1,
  'Relatório enviado não é excluído'
);

select throws_ok(
  $$insert into public.client_report_documents (
      workspace_id, report_id, version, object_path, size_bytes, checksum_sha256
    ) values (
      current_setting('test.workspace')::uuid,
      (select id from public.client_reports limit 1), 1,
      current_setting('test.other_workspace') || '/reports/x.pdf', 10, repeat('a', 64)
    )$$,
  '23514',
  null,
  'PDF fora da pasta do workspace é recusado'
);

select lives_ok(
  $$insert into public.client_report_documents (
      workspace_id, report_id, version, object_path, size_bytes, checksum_sha256
    ) values (
      current_setting('test.workspace')::uuid,
      (select id from public.client_reports limit 1), 1,
      current_setting('test.workspace') || '/reports/r1/v1/relatorio.pdf', 2048, repeat('a', 64)
    )$$,
  'O dono anexa o PDF final'
);

select is(
  (select public.delete_client_record('95959595-0001-4959-8959-959595959595'::uuid)),
  'blocked'::text,
  'Cliente com relatório não é excluído: só arquivado'
);

-- O outro dono não enxerga, não altera e não importa para o cliente alheio.
select set_config('request.jwt.claim.sub', '96969696-9696-4969-8969-969696969696', true);
select is(
  (select count(*)::int from public.client_report_settings)
    + (select count(*)::int from public.client_report_metrics)
    + (select count(*)::int from public.client_reports)
    + (select count(*)::int from public.client_report_documents),
  0,
  'Outro workspace não enxerga configuração, números, relatórios nem PDFs'
);

select throws_ok(
  $$select public.import_client_report(jsonb_build_object(
    'client_id', '95959595-0001-4959-8959-959595959595', 'periods', '[]'::jsonb
  ))$$,
  '42501',
  null,
  'Outro workspace não importa para o cliente alheio'
);

select throws_ok(
  $$insert into public.client_report_metrics (
      workspace_id, client_id, period_kind, period_start, period_end
    ) values (
      current_setting('test.other_workspace')::uuid,
      '95959595-0001-4959-8959-959595959595'::uuid,
      'month', date '2026-12-01', date '2026-12-31'
    )$$,
  '23503',
  null,
  'Números não apontam para cliente de outro workspace'
);

update public.client_report_metrics set spend = 1;
select set_config('request.jwt.claim.sub', '95959595-9595-4959-8959-959595959595', true);
select is(
  (select spend from public.client_report_metrics where period_start = date '2026-10-01'),
  1500.50::numeric(15,2),
  'Outro workspace não altera os números'
);

select ok(
  not has_table_privilege('anon', 'public.client_reports', 'select')
    and not has_table_privilege('anon', 'public.client_report_metrics', 'select')
    and not has_table_privilege('anon', 'public.client_report_settings', 'select')
    and not has_table_privilege('anon', 'public.client_report_documents', 'select'),
  'Visitante anônimo não lê nenhuma tabela de relatório'
);

select ok(
  not has_column_privilege('authenticated', 'public.client_report_metrics', 'workspace_id', 'update')
    and not has_column_privilege('authenticated', 'public.client_reports', 'client_id', 'update'),
  'Workspace e cliente do registro não mudam por update'
);

select is(
  (select cardinality(public.reset_current_workspace_operational_data_with_documents('EXCLUIR TUDO'))),
  1,
  'EXCLUIR TUDO apaga relatórios e devolve o PDF para limpar o Storage'
);

select * from finish();
rollback;
