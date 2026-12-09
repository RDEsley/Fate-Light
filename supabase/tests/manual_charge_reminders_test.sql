begin;

select plan(6);

insert into auth.users (id, email)
values
  ('c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', 'manual-a@example.test'),
  ('d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4', 'manual-b@example.test');

select set_config('request.jwt.claim.sub', 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
      'Manual A', 'Manual A',
      (select array_agg(id order by document_type) from public.legal_documents where status = 'published' and is_required)
    )$$,
  'Cria o workspace A'
);
reset role;

select set_config('request.jwt.claim.sub', 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4', true);
set local role authenticated;
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
      'Manual B', 'Manual B',
      (select array_agg(id order by document_type) from public.legal_documents where status = 'published' and is_required)
    )$$,
  'Cria o workspace B'
);
reset role;

select set_config('request.jwt.claim.sub', 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', true);

insert into public.clients (id, workspace_id, kind, name, commercial_status)
select 'c3c3c3c3-0001-4c3c-8c3c-c3c3c3c3c3c3', workspace_id, 'company', 'Floricultura', 'active'
from public.workspace_members where user_id = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';

insert into public.charges (id, workspace_id, client_id, description, due_date, company_revenue, status)
select 'c3c3c3c3-0c01-4c3c-8c3c-c3c3c3c3c3c3', workspace_id,
  'c3c3c3c3-0001-4c3c-8c3c-c3c3c3c3c3c3', 'Gestão de tráfego', '2026-12-10', 150, 'pending'
from public.workspace_members where user_id = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';

-- O dono registra o lembrete enviado na própria cobrança.
set local role authenticated;
update public.charges set reminded_at = '2026-12-10 12:00:00+00'
where id = 'c3c3c3c3-0c01-4c3c-8c3c-c3c3c3c3c3c3';
reset role;

select is(
  (select reminded_at from public.charges where id = 'c3c3c3c3-0c01-4c3c-8c3c-c3c3c3c3c3c3'),
  '2026-12-10 12:00:00+00'::timestamptz,
  'O dono registra o lembrete manual na cobrança'
);

-- Outro workspace não enxerga nem altera a cobrança.
select set_config('request.jwt.claim.sub', 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4', true);
set local role authenticated;
update public.charges set reminded_at = '2026-12-11 12:00:00+00'
where id = 'c3c3c3c3-0c01-4c3c-8c3c-c3c3c3c3c3c3';
reset role;

select is(
  (select reminded_at from public.charges where id = 'c3c3c3c3-0c01-4c3c-8c3c-c3c3c3c3c3c3'),
  '2026-12-10 12:00:00+00'::timestamptz,
  'Outro workspace não registra lembrete na cobrança alheia'
);

-- Canal de atendimento da mensagem: o dono grava; texto curto demais é recusado.
select set_config('request.jwt.claim.sub', 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', true);
set local role authenticated;
select lives_ok(
  $$insert into public.whatsapp_reminder_settings (workspace_id, support_contact)
    select workspace_id, '(61) 90000-0000 ou contato@example.test'
    from public.workspace_members where user_id = auth.uid()$$,
  'O dono salva o canal de atendimento'
);
select throws_ok(
  $$update public.whatsapp_reminder_settings set support_contact = ' a '$$,
  '23514',
  null,
  'Canal de atendimento precisa de pelo menos 3 caracteres'
);
reset role;

select * from finish();
rollback;
