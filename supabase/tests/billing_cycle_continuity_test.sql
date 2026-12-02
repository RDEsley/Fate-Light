begin;

select plan(30);

insert into auth.users (id, email)
values ('5c5c5c5c-5c5c-45c5-85c5-5c5c5c5c5c5c', 'billing-cycle@example.test');

select set_config('request.jwt.claim.sub', '5c5c5c5c-5c5c-45c5-85c5-5c5c5c5c5c5c', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
      'Owner Ciclo', 'Workspace Ciclo',
      (select array_agg(id order by document_type) from public.legal_documents where status = 'published' and is_required)
    )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '5c5c5c5c-5c5c-45c5-85c5-5c5c5c5c5c5c'::uuid),
  true
);

reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values
  ('5c5c5c5c-0001-45c5-85c5-5c5c5c5c5c5c', current_setting('test.workspace')::uuid,
    'company', 'Cliente Ciclo', 'active'),
  ('5c5c5c5c-0002-45c5-85c5-5c5c5c5c5c5c', current_setting('test.workspace')::uuid,
    'company', 'Cliente Lista Negra', 'active');
set local role authenticated;

create function pg_temp.apply(p_client uuid, p_name text, p_due date, p_promo numeric default null)
returns uuid
language sql
as $$
  select public.apply_service_to_client(
    p_client, null, p_name, null,
    300, 'none', 0, 0, 0, true,
    'monthly', p_due, p_due, 1,
    p_promo, case when p_promo is null then null else 3 end, null, null, null
  );
$$;

create function pg_temp.pending(p_service uuid)
returns text
language sql
as $$
  select coalesce(string_agg(due_date::text, ',' order by due_date), '')
  from public.charges
  where client_service_id = p_service and status = 'pending';
$$;

create function pg_temp.next_due(p_service uuid)
returns text
language sql
as $$
  select next_due_date::text from public.client_services where id = p_service;
$$;

-- 1. Cancelar o ciclo atual cria o próximo e não consome a promoção.
select set_config('test.cancel',
  pg_temp.apply('5c5c5c5c-0001-45c5-85c5-5c5c5c5c5c5c', 'Cancelamento', date '2026-01-10', 100)::text,
  true);
select results_eq(
  $$select public.cancel_charge(
      (select id from public.charges where client_service_id = current_setting('test.cancel')::uuid),
      'client_withdrew', 'Cliente pediu', true
    ) ->> 'scheduled'$$,
  array['true'],
  'Cancelar a cobrança do ciclo atual gera a do próximo ciclo'
);
select is(pg_temp.pending(current_setting('test.cancel')::uuid), '2026-02-10',
  'O próximo ciclo nasce no mês seguinte');
select is(pg_temp.next_due(current_setting('test.cancel')::uuid), '2026-02-10',
  'O próximo vencimento do serviço acompanha');
select is(
  (select company_revenue from public.charges
    where client_service_id = current_setting('test.cancel')::uuid and status = 'pending'),
  100::numeric,
  'O ciclo cancelado não consome a promoção'
);
select results_eq(
  $$select public.cancel_charge(
      (select id from public.charges where client_service_id = current_setting('test.cancel')::uuid
        and status = 'cancelled'),
      'client_withdrew', 'De novo', true
    ) ->> 'status'$$,
  array['not_pending'],
  'Cancelar de novo não muda nada'
);

-- 2. Sem gerar o próximo, o serviço fica sem pendente; a reposição manual resolve.
select lives_ok(
  $$select public.cancel_charge(
      (select id from public.charges where client_service_id = current_setting('test.cancel')::uuid
        and status = 'pending'),
      'renegotiated', 'Renegociado', false
    )$$,
  'Cancela sem gerar o próximo ciclo'
);
select is(pg_temp.pending(current_setting('test.cancel')::uuid), '',
  'Sem pedido, nenhuma cobrança nova é criada');
select is(pg_temp.next_due(current_setting('test.cancel')::uuid), '2026-03-10',
  'A agenda passa da data cancelada');
select results_eq(
  $$select public.restore_service_cycle(current_setting('test.cancel')::uuid) ->> 'status'$$,
  array['scheduled'],
  'A reposição manual cria o ciclo que faltava'
);
select ok(
  (select min(due_date) >= current_date - 1 from public.charges
    where client_service_id = current_setting('test.cancel')::uuid and status = 'pending'),
  'A reposição não cria cobrança retroativa'
);
select results_eq(
  $$select public.restore_service_cycle(current_setting('test.cancel')::uuid) ->> 'status'$$,
  array['already_pending'],
  'Com pendente, a reposição não duplica'
);

-- 3. Pagar com o serviço pausado e retomar repõe o ciclo de hoje em diante.
select set_config('test.paused',
  pg_temp.apply('5c5c5c5c-0001-45c5-85c5-5c5c5c5c5c5c', 'Pausa', current_date - 60)::text, true);
select results_eq(
  $$select public.set_client_service_state(current_setting('test.paused')::uuid, 'paused') ->> 'status'$$,
  array['updated'],
  'Pausa o serviço'
);
select lives_ok(
  $$select public.settle_charge_and_schedule_next(
      (select id from public.charges where client_service_id = current_setting('test.paused')::uuid),
      'Pix')$$,
  'Recebe a cobrança com o serviço pausado'
);
select is(pg_temp.pending(current_setting('test.paused')::uuid), '',
  'Pausado não gera cobrança nova');
select results_eq(
  $$select public.set_client_service_state(current_setting('test.paused')::uuid, 'active') ->> 'scheduled'$$,
  array['true'],
  'Retomar cria a cobrança do ciclo'
);
select ok(
  (select count(*) = 1 and min(due_date) >= current_date - 1 from public.charges
    where client_service_id = current_setting('test.paused')::uuid and status = 'pending'),
  'A retomada cria uma única cobrança, de hoje em diante'
);

-- 4. Quitar fora de ordem não recua a agenda nem duplica ciclo remarcado.
select set_config('test.order',
  pg_temp.apply('5c5c5c5c-0001-45c5-85c5-5c5c5c5c5c5c', 'Ordem', date '2026-01-10')::text, true);
reset role;
insert into public.charges (
  workspace_id, client_id, client_service_id, description, due_date, company_revenue, status
) values (
  current_setting('test.workspace')::uuid, '5c5c5c5c-0001-45c5-85c5-5c5c5c5c5c5c',
  current_setting('test.order')::uuid, 'Ordem', date '2026-02-15', 300, 'pending'
);
set local role authenticated;
select is(
  public.settle_charge_and_schedule_next(
    (select id from public.charges where client_service_id = current_setting('test.order')::uuid
      and due_date = date '2026-01-10'),
    'Pix')::text,
  '2026-02-15',
  'Pagar janeiro com fevereiro remarcado segue para a cobrança existente'
);
select is(pg_temp.pending(current_setting('test.order')::uuid), '2026-02-15',
  'Nenhuma cobrança duplicada em 10/02');
select is(
  public.settle_charge_and_schedule_next(
    (select id from public.charges where client_service_id = current_setting('test.order')::uuid
      and due_date = date '2026-02-15'),
    'Pix')::text,
  '2026-03-15',
  'O ciclo seguinte parte da data remarcada'
);

-- 5. Cliente em lista negra não gera cobrança nova (ADR-0015).
select set_config('test.blacklist',
  pg_temp.apply('5c5c5c5c-0002-45c5-85c5-5c5c5c5c5c5c', 'Lista', date '2026-01-10')::text, true);
reset role;
update public.clients set commercial_status = 'blacklist'
where id = '5c5c5c5c-0002-45c5-85c5-5c5c5c5c5c5c';
set local role authenticated;
select lives_ok(
  $$select public.settle_charge_and_schedule_next(
      (select id from public.charges where client_service_id = current_setting('test.blacklist')::uuid),
      'Pix')$$,
  'Recebe a dívida do cliente em lista negra'
);
select is(pg_temp.pending(current_setting('test.blacklist')::uuid), '',
  'Lista negra não gera o próximo ciclo');

-- 6. O liquidado não é reescrito pela API.
select throws_ok(
  $$update public.charges set company_revenue = 1
    where client_service_id = current_setting('test.order')::uuid and status = 'paid'$$,
  '42501',
  null,
  'Dono não reescreve cobrança paga direto pela API'
);
select throws_ok(
  $$update public.charges set status = 'paid', paid_at = statement_timestamp(), payment_method = 'Pix'
    where client_service_id = current_setting('test.order')::uuid and status = 'pending'$$,
  '42501',
  null,
  'Quitar direto pela API, sem agendar o próximo ciclo, é recusado'
);
select lives_ok(
  $$update public.charges set notes = 'Observação posterior'
    where client_service_id = current_setting('test.order')::uuid and status = 'paid'$$,
  'Observação da cobrança paga continua editável'
);
select lives_ok(
  $$insert into public.charges (
      workspace_id, client_id, description, due_date, company_revenue, status, paid_at,
      payment_method
    ) values (
      current_setting('test.workspace')::uuid, '5c5c5c5c-0001-45c5-85c5-5c5c5c5c5c5c',
      'Receita anterior', date '2025-06-01', 1000, 'paid', '2025-06-01 12:00+00', 'Histórico'
    )$$,
  'Registra receita anterior ao sistema'
);
select lives_ok(
  $$update public.charges
    set company_revenue = 1200, due_date = date '2025-07-01', paid_at = '2025-07-01 12:00+00'
    where payment_method = 'Histórico'$$,
  'Receita anterior segue editável (ADR-0017)'
);
select throws_ok(
  $$insert into public.charges (
      workspace_id, client_id, description, due_date, company_revenue, status, paid_at,
      payment_method
    ) values (
      current_setting('test.workspace')::uuid, '5c5c5c5c-0001-45c5-85c5-5c5c5c5c5c5c',
      'Futuro', current_date + 30, 10, 'paid', (current_date + 30) + time '12:00', 'Pix'
    )$$,
  '23514',
  null,
  'Pagamento no futuro é recusado'
);

-- 7. Parcelamento de valores grandes não estoura integer.
select lives_ok(
  $$select public.apply_service_to_client(
      '5c5c5c5c-0001-45c5-85c5-5c5c5c5c5c5c', null, 'Obra grande', null,
      22000000, 'none', 0, 0, 0, true,
      'single', current_date, current_date, 3,
      null, null, null, null, null
    )$$,
  'Parcela R$ 22 milhões em três vezes'
);
select is(
  (select sum(company_revenue) from public.charges where description like 'Obra grande%'),
  22000000::numeric,
  'As parcelas somam o total exato'
);

select * from finish();
rollback;
