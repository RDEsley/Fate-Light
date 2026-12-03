begin;

-- O dono de outro workspace (B) conhece os ids do workspace A, como alguém que leu o código e
-- conseguiu um id. Nenhuma das funções privilegiadas pode alterar ou apagar nada de A.
select plan(15);

insert into auth.users (id, email)
values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'workspace-a@example.test'),
  ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'workspace-b@example.test');

select set_config('request.jwt.claim.role', 'authenticated', true);

select set_config('request.jwt.claim.sub', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', true);
set local role authenticated;
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
      'Dono A', 'Workspace A',
      (select array_agg(id order by document_type) from public.legal_documents
        where status = 'published' and is_required)
    )$$,
  'Cria o workspace A'
);
reset role;

select set_config('test.workspace_a',
  (select id::text from public.workspaces
    where created_by = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'::uuid),
  true);

insert into public.clients (id, workspace_id, kind, name, commercial_status)
values
  ('a1a1a1a1-0001-4a1a-8a1a-a1a1a1a1a1a1', current_setting('test.workspace_a')::uuid,
    'company', 'Cliente A', 'active'),
  ('a1a1a1a1-0002-4a1a-8a1a-a1a1a1a1a1a1', current_setting('test.workspace_a')::uuid,
    'company', 'Cliente A sem vínculos', 'active');

insert into public.services (id, workspace_id, name)
values ('a1a1a1a1-0003-4a1a-8a1a-a1a1a1a1a1a1', current_setting('test.workspace_a')::uuid,
  'Serviço A');

insert into public.domains (id, workspace_id, client_id, domain, expires_on, payment_responsibility)
values ('a1a1a1a1-0004-4a1a-8a1a-a1a1a1a1a1a1', current_setting('test.workspace_a')::uuid,
  'a1a1a1a1-0001-4a1a-8a1a-a1a1a1a1a1a1', 'cliente-a.example', date '2027-01-01', 'Cliente');

insert into public.manual_alerts (id, workspace_id, title, due_on, recurrence, recurrence_anchor_on)
values ('a1a1a1a1-0005-4a1a-8a1a-a1a1a1a1a1a1', current_setting('test.workspace_a')::uuid,
  'Lembrete A', date '2026-12-10', 'monthly', date '2026-12-10');

set local role authenticated;
select set_config('test.client_service_a',
  public.apply_service_to_client(
    'a1a1a1a1-0001-4a1a-8a1a-a1a1a1a1a1a1', null, 'Contrato A', null,
    300, 'none', 0, 0, 0, true,
    'single', date '2026-12-10', date '2026-12-10', 1,
    null, null, null, null, null
  )::text,
  true);

select set_config('request.jwt.claim.sub', 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', true);
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
      'Dono B', 'Workspace B',
      (select array_agg(id order by document_type) from public.legal_documents
        where status = 'published' and is_required)
    )$$,
  'Cria o workspace B'
);

-- Devolve o resultado da chamada ou o SQLSTATE do erro, para comparar com "não existe".
create function pg_temp.attempt(p_sql text)
returns text
language plpgsql
as $$
declare
  v_result text;
begin
  execute p_sql into v_result;
  return coalesce(v_result, 'null');
exception when others then
  return 'error:' || sqlstate;
end;
$$;

select ok(
  pg_temp.attempt($$select public.delete_client_record('a1a1a1a1-0002-4a1a-8a1a-a1a1a1a1a1a1')$$)
    in ('not_found', 'error:42501'),
  'B não apaga cliente de A'
);
select ok(
  pg_temp.attempt($$select public.delete_catalog_service('a1a1a1a1-0003-4a1a-8a1a-a1a1a1a1a1a1', true)$$)
    in ('not_found', 'error:42501'),
  'B não apaga serviço do catálogo de A'
);
select ok(
  pg_temp.attempt(format('select public.delete_client_service_cascade(%L, true)',
    current_setting('test.client_service_a')))
    in ('not_found', 'error:42501'),
  'B não apaga serviço contratado de A'
);
select ok(
  pg_temp.attempt($$select public.delete_domain_record('a1a1a1a1-0004-4a1a-8a1a-a1a1a1a1a1a1')$$)
    in ('not_found', 'error:42501'),
  'B não apaga domínio de A'
);
select ok(
  pg_temp.attempt($$select public.resolve_manual_alert('a1a1a1a1-0005-4a1a-8a1a-a1a1a1a1a1a1', null)$$)
    in ('not_found', 'error:42501'),
  'B não resolve lembrete de A'
);
select ok(
  pg_temp.attempt(format('select public.set_client_service_installments(%L, 3)',
    current_setting('test.client_service_a')))
    in ('not_found', 'error:42501'),
  'B não parcela serviço de A'
);
select ok(
  pg_temp.attempt(format(
    $sql$select public.update_client_service(%L, 'Invadido', null, 1, 'none', 0, 0, 0, true,
      'single', null, null, null, null, null, null)$sql$,
    current_setting('test.client_service_a')))
    in ('not_found', 'error:42501'),
  'B não edita serviço contratado de A'
);

select results_eq(
  $$select count(*) from public.clients$$,
  array[0::bigint],
  'B continua sem enxergar os clientes de A'
);

reset role;

select results_eq(
  format($$select count(*) from public.clients where workspace_id = %L$$,
    current_setting('test.workspace_a')),
  array[2::bigint],
  'Os clientes de A continuam lá'
);
select results_eq(
  $$select count(*) from public.services where id = 'a1a1a1a1-0003-4a1a-8a1a-a1a1a1a1a1a1'$$,
  array[1::bigint],
  'O catálogo de A continua lá'
);
select results_eq(
  format($$select name || '/' || installment_count from public.client_services where id = %L$$,
    current_setting('test.client_service_a')),
  array['Contrato A/1'],
  'O serviço contratado de A não mudou'
);
select results_eq(
  $$select count(*) from public.domains where id = 'a1a1a1a1-0004-4a1a-8a1a-a1a1a1a1a1a1'$$,
  array[1::bigint],
  'O domínio de A continua lá'
);
select results_eq(
  $$select state from public.manual_alerts where id = 'a1a1a1a1-0005-4a1a-8a1a-a1a1a1a1a1a1'$$,
  array['open'],
  'O lembrete de A continua aberto'
);

select * from finish();
rollback;
