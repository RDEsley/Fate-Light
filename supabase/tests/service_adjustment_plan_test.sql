begin;

select plan(7);

insert into auth.users (id, email)
values
  ('a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7', 'adjust-a@example.test'),
  ('b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8', 'adjust-b@example.test');

select set_config('request.jwt.claim.role', 'authenticated', true);

select set_config('request.jwt.claim.sub', 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8', true);
set local role authenticated;
select * from public.bootstrap_identity_workspace(
  'Reajuste B', 'Reajuste B',
  (select array_agg(id order by document_type) from public.legal_documents where status = 'published' and is_required)
);
reset role;

select set_config('request.jwt.claim.sub', 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7', true);
set local role authenticated;
select * from public.bootstrap_identity_workspace(
  'Reajuste A', 'Reajuste A',
  (select array_agg(id order by document_type) from public.legal_documents where status = 'published' and is_required)
);
reset role;

select set_config(
  'test.workspace',
  (select id::text from public.workspaces where created_by = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7'::uuid),
  true
);

insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  'a7a7a7a7-0001-4a7a-8a7a-a7a7a7a7a7a7', current_setting('test.workspace')::uuid,
  'company', 'Cliente Reajuste', 'active'
);

insert into public.client_services (
  id, workspace_id, client_id, name, company_revenue, billing_type, start_date, next_due_date, status
) values (
  'a7a7a7a7-0002-4a7a-8a7a-a7a7a7a7a7a7', current_setting('test.workspace')::uuid,
  'a7a7a7a7-0001-4a7a-8a7a-a7a7a7a7a7a7', 'Gestão mensal', 300, 'monthly',
  date '2026-12-01', date '2027-01-10', 'active'
);

select is(
  (select adjustment_repeats from public.client_services
    where id = 'a7a7a7a7-0002-4a7a-8a7a-a7a7a7a7a7a7'),
  true,
  'Lembrete existente continua recorrente por padrão'
);

-- O dono agenda um aviso único, com o novo valor no lugar do percentual (acima de 100%).
set local role authenticated;
select lives_ok(
  $$update public.client_services
    set adjustment_interval_months = 1, adjustment_rate = null, adjustment_repeats = false,
      adjustment_target_price = 700, next_adjustment_date = date '2027-01-01'
    where id = 'a7a7a7a7-0002-4a7a-8a7a-a7a7a7a7a7a7'$$,
  'Reajuste único com novo valor e sem percentual é aceito'
);

select throws_ok(
  $$update public.client_services set adjustment_target_price = 0
    where id = 'a7a7a7a7-0002-4a7a-8a7a-a7a7a7a7a7a7'$$,
  '23514',
  null,
  'Novo valor precisa ser maior que zero'
);

select throws_ok(
  $$update public.client_services set adjustment_rate = 120
    where id = 'a7a7a7a7-0002-4a7a-8a7a-a7a7a7a7a7a7'$$,
  '23514',
  null,
  'Percentual continua limitado a 100'
);

select throws_ok(
  $$update public.client_services set next_adjustment_date = null
    where id = 'a7a7a7a7-0002-4a7a-8a7a-a7a7a7a7a7a7'$$,
  '23514',
  null,
  'Lembrete ligado continua exigindo a data da revisão'
);

-- Encerrar o lembrete único limpa tudo de uma vez.
select lives_ok(
  $$update public.client_services
    set adjustment_interval_months = null, adjustment_rate = null, adjustment_repeats = true,
      adjustment_target_price = null, next_adjustment_date = null
    where id = 'a7a7a7a7-0002-4a7a-8a7a-a7a7a7a7a7a7'$$,
  'Registrar o reajuste único encerra o lembrete'
);
reset role;

-- Outro workspace não altera o plano de reajuste alheio.
select set_config('request.jwt.claim.sub', 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8', true);
set local role authenticated;
update public.client_services set adjustment_target_price = 999
where id = 'a7a7a7a7-0002-4a7a-8a7a-a7a7a7a7a7a7';
reset role;

select is(
  (select adjustment_target_price from public.client_services
    where id = 'a7a7a7a7-0002-4a7a-8a7a-a7a7a7a7a7a7'),
  null::numeric,
  'Outro workspace não grava no serviço alheio'
);

select * from finish();
rollback;
