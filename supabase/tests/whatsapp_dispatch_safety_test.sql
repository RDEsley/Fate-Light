begin;

select plan(20);

insert into auth.users (id, email)
values ('6d6d6d6d-6d6d-46d6-86d6-6d6d6d6d6d6d', 'dispatch@example.test');

select set_config('request.jwt.claim.sub', '6d6d6d6d-6d6d-46d6-86d6-6d6d6d6d6d6d', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
      'Owner Envio', 'Workspace Envio',
      (select array_agg(id order by document_type) from public.legal_documents where status = 'published' and is_required)
    )$$,
  'Cria o workspace de teste'
);
select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '6d6d6d6d-6d6d-46d6-86d6-6d6d6d6d6d6d'::uuid),
  true
);
reset role;

update public.workspaces set timezone = 'America/Sao_Paulo'
where id = current_setting('test.workspace')::uuid;

-- A < B na ordem de ids: o lote de um cliente pega o A primeiro.
insert into public.clients (id, workspace_id, kind, name, commercial_status, phone)
values
  ('6d6d6d6d-000a-46d6-86d6-6d6d6d6d6d6d', current_setting('test.workspace')::uuid, 'company',
    'Cliente A', 'active', '(61) 99999-0001'),
  ('6d6d6d6d-000b-46d6-86d6-6d6d6d6d6d6d', current_setting('test.workspace')::uuid, 'company',
    'Cliente B', 'active', '(61) 99999-0002'),
  ('6d6d6d6d-000c-46d6-86d6-6d6d6d6d6d6d', current_setting('test.workspace')::uuid, 'company',
    'Cliente C', 'blacklist', '(61) 99999-0003');

insert into public.charges (id, workspace_id, client_id, description, due_date, company_revenue)
values
  ('6d6d6d6d-0ca1-46d6-86d6-6d6d6d6d6d6d', current_setting('test.workspace')::uuid,
    '6d6d6d6d-000a-46d6-86d6-6d6d6d6d6d6d', 'Cobrança A', '2026-12-10', 100),
  ('6d6d6d6d-0cb1-46d6-86d6-6d6d6d6d6d6d', current_setting('test.workspace')::uuid,
    '6d6d6d6d-000b-46d6-86d6-6d6d6d6d6d6d', 'Cobrança B', '2026-12-10', 100),
  ('6d6d6d6d-0cc1-46d6-86d6-6d6d6d6d6d6d', current_setting('test.workspace')::uuid,
    '6d6d6d6d-000c-46d6-86d6-6d6d6d6d6d6d', 'Cobrança C', '2026-12-10', 100);

insert into public.whatsapp_reminder_settings (workspace_id, enabled, phone_number_id, template_due)
values (current_setting('test.workspace')::uuid, true, '1234567890', 'cobranca_hoje');
insert into public.client_whatsapp_preferences (workspace_id, client_id, enabled)
select current_setting('test.workspace')::uuid, client.id, true
from public.clients as client
where client.workspace_id = current_setting('test.workspace')::uuid;

set local role authenticated;
select results_eq(
  $$select public.set_whatsapp_access_token('EAAG-token-de-teste-bem-longo')$$,
  array[true],
  'Grava o token pelo RPC'
);
reset role;
select ok(
  not exists (
    select 1 from information_schema.columns
    where table_schema = 'private' and table_name = 'whatsapp_credentials'
      and column_name = 'access_token'
  )
  and exists (
    select 1 from vault.decrypted_secrets as secret
    join private.whatsapp_credentials as credential on credential.secret_id = secret.id
    where credential.workspace_id = current_setting('test.workspace')::uuid
      and secret.decrypted_secret = 'EAAG-token-de-teste-bem-longo'
  ),
  'O token fica cifrado no Vault, não em texto simples na tabela'
);

-- Serviço pausado do cliente A com cobrança no mesmo dia.
set local role authenticated;
select set_config('test.paused', public.apply_service_to_client(
  '6d6d6d6d-000a-46d6-86d6-6d6d6d6d6d6d', null, 'Serviço pausado', null,
  50, 'none', 0, 0, 0, true, 'monthly', date '2026-12-10', date '2026-12-10', 1,
  null, null, null, null, null
)::text, true);
select results_eq(
  $$select public.set_client_service_state(current_setting('test.paused')::uuid, 'paused') ->> 'status'$$,
  array['updated'],
  'Pausa o serviço do cliente A'
);
reset role;

set local role service_role;
select results_eq(
  $$select array_agg(description || ':' || access_token)
    from public.claim_whatsapp_reminders('2026-12-10 12:00+00', 1)$$,
  $$select array['Cobrança A:EAAG-token-de-teste-bem-longo']$$,
  'O lote conta clientes, um por chamada, e entrega o token decifrado ao agendador'
);
select results_eq(
  $$select array_agg(description) from public.claim_whatsapp_reminders('2026-12-10 12:00:10+00')$$,
  $$select array['Cobrança B']$$,
  'A chamada seguinte pega o restante, sem repetir o que está em andamento'
);
reset role;

select is(
  (select count(*)::integer from public.whatsapp_reminder_deliveries
    where charge_id = '6d6d6d6d-0cc1-46d6-86d6-6d6d6d6d6d6d'
       or charge_id in (select id from public.charges
         where client_service_id = current_setting('test.paused')::uuid)),
  0,
  'Lista negra e serviço pausado não recebem lembrete'
);

set local role service_role;
select lives_ok(
  $$select public.mark_whatsapp_dispatch(array_agg(id))
    from public.whatsapp_reminder_deliveries
    where charge_id = '6d6d6d6d-0ca1-46d6-86d6-6d6d6d6d6d6d'$$,
  'Marca o início do envio do lembrete A'
);
reset role;
-- A marca usa o relógio real; o cenário fixa o instante no mesmo dia simulado do teste.
update public.whatsapp_reminder_deliveries
set dispatch_started_at = '2026-12-10 12:05+00'
where dispatch_started_at is not null;
set local role service_role;
select results_eq(
  $$select array_agg(description) from public.claim_whatsapp_reminders('2026-12-10 12:30+00')$$,
  $$select array['Cobrança B']$$,
  'Sem marca de envio, a entrega interrompida volta; com marca, não'
);
reset role;

select results_eq(
  $$select status, attempts::integer, error_message like 'Envio sem confirmação%'
    from public.whatsapp_reminder_deliveries
    where charge_id = '6d6d6d6d-0ca1-46d6-86d6-6d6d6d6d6d6d'$$,
  $$values ('failed'::text, 3, true)$$,
  'Envio iniciado sem confirmação termina como falha e não é repetido'
);

-- Status do webhook vale para as cobranças agrupadas na mesma mensagem.
update public.whatsapp_reminder_deliveries
set status = 'sent', wa_message_id = case
  when charge_id = '6d6d6d6d-0cb1-46d6-86d6-6d6d6d6d6d6d' then 'wamid.grupo'
  else 'wamid.grupo#2'
end
where charge_id in ('6d6d6d6d-0ca1-46d6-86d6-6d6d6d6d6d6d', '6d6d6d6d-0cb1-46d6-86d6-6d6d6d6d6d6d');

set local role service_role;
select results_eq(
  $$select public.record_whatsapp_status('wamid.grupo', 'delivered')$$,
  array[true],
  'Webhook atualiza a mensagem agrupada'
);
select results_eq(
  $$select public.record_whatsapp_status('wamid.grupo#2', 'read')$$,
  array[false],
  'Identificador interno de agrupamento não vem da Meta'
);
reset role;
select is(
  (select count(*)::integer from public.whatsapp_reminder_deliveries where status = 'delivered'),
  2,
  'Todas as cobranças da mensagem recebem o status'
);

-- Privilégios das funções novas.
select ok(
  has_function_privilege('service_role', 'public.purge_expired_agent_data()', 'execute')
  and not has_function_privilege('authenticated', 'public.purge_expired_agent_data()', 'execute')
  and not has_function_privilege('authenticated', 'public.mark_whatsapp_dispatch(uuid[])', 'execute')
  and not has_function_privilege('anon', 'public.cancel_charge(uuid, text, text, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.cancel_charge(uuid, text, text, boolean)', 'execute'),
  'Limpeza e marca de envio só pelo servidor; cancelamento só por usuário autenticado'
);
set local role service_role;
select lives_ok(
  $$select public.purge_expired_agent_data()$$,
  'O agendador limpa os dados vencidos do assistente'
);
reset role;

-- Resolver um lembrete que se repete fecha e cria o próximo juntos.
set local role authenticated;
insert into public.manual_alerts (workspace_id, title, due_on, severity, recurrence)
values (current_setting('test.workspace')::uuid, 'Relatório mensal', '2026-12-05', 'warning', 'monthly');
select results_eq(
  $$select public.resolve_manual_alert(
      (select id from public.manual_alerts where title = 'Relatório mensal' and state = 'open'),
      date '2027-01-05')$$,
  array['repeated'],
  'Resolve e agenda a próxima ocorrência'
);
select results_eq(
  $$select due_on::text, recurrence_anchor_on::text from public.manual_alerts
    where title = 'Relatório mensal' and state = 'open'$$,
  $$values ('2027-01-05'::text, '2026-12-05'::text)$$,
  'A próxima ocorrência mantém a âncora da série'
);
select results_eq(
  $$select public.resolve_manual_alert(
      (select id from public.manual_alerts where title = 'Relatório mensal' and state = 'resolved'),
      date '2027-01-05')$$,
  array['not_open'],
  'Um segundo envio não duplica a série'
);
select throws_ok(
  $$select public.resolve_manual_alert(
      (select id from public.manual_alerts where title = 'Relatório mensal' and state = 'open'),
      date '2027-01-01')$$,
  '23514',
  null,
  'A próxima ocorrência não pode vir antes da atual'
);
reset role;

-- A listagem de clientes conta as empresas/marcas ativas.
insert into public.client_entities (workspace_id, client_id, entity_type, display_name, status)
values (current_setting('test.workspace')::uuid, '6d6d6d6d-000a-46d6-86d6-6d6d6d6d6d6d',
  'company', 'Loja Centro', 'active');
set local role authenticated;
select results_eq(
  $$select name, active_entities::integer from public.client_directory
    where name in ('Cliente A', 'Cliente B') order by name$$,
  $$values ('Cliente A'::text, 1), ('Cliente B'::text, 0)$$,
  'A view expõe a contagem de empresas/marcas ativas'
);
reset role;

select * from finish();
rollback;
