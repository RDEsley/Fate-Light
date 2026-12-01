begin;

select plan(17);

select results_eq(
  $$select
      private.next_billing_date(date '2026-01-31', 'monthly', 31)::text,
      private.next_billing_date(date '2026-02-28', 'monthly', 31)::text,
      private.next_billing_date(date '2028-01-31', 'monthly', 31)::text,
      private.next_billing_date(date '2026-02-28', 'monthly', 30)::text,
      private.next_billing_date(date '2026-11-30', 'quarterly', 31)::text,
      private.next_billing_date(date '2028-02-29', 'annual', 29)::text,
      private.next_billing_date(date '2031-02-28', 'annual', 29)::text,
      private.next_billing_date(date '2026-02-28', 'weekly', 31)::text,
      private.next_billing_date(date '2026-02-28', 'monthly', null)::text$$,
  $$values (
    '2026-02-28'::text, '2026-03-31'::text, '2028-02-29'::text, '2026-03-30'::text,
    '2027-02-28'::text, '2029-02-28'::text, '2032-02-29'::text, '2026-03-07'::text,
    '2026-03-28'::text
  )$$,
  'Próximo vencimento segue o dia da série, com fim de mês, bissexto e virada de ano'
);

insert into auth.users (id, email)
values ('89898989-8989-4898-8898-898989898989', 'billing-day@example.test');

select set_config('request.jwt.claim.sub', '89898989-8989-4898-8898-898989898989', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Billing Day', 'Workspace Billing Day',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '89898989-8989-4898-8898-898989898989'::uuid),
  true
);

reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  '89898989-0001-4898-8898-898989898989',
  current_setting('test.workspace')::uuid,
  'company', 'Cliente Dia 31', 'active'
);
set local role authenticated;

select lives_ok(
  $$select set_config('test.service', public.apply_service_to_client(
    '89898989-0001-4898-8898-898989898989'::uuid, null,
    'Mensalidade', null,
    300, 'none', 0, 0, 0, true,
    'monthly', date '2026-01-01', date '2026-01-31', 1,
    null, null, null, null, null
  )::text, true)$$,
  'Aplica um serviço mensal com vencimento no dia 31'
);

create function pg_temp.pay_pending() returns text
language sql
as $$
  select public.settle_charge_and_schedule_next(charge.id, 'Pix')::text
  from public.charges as charge
  where charge.client_service_id = current_setting('test.service')::uuid
    and charge.status = 'pending';
$$;

select is(pg_temp.pay_pending(), '2026-02-28', 'Janeiro pago agenda o fim de fevereiro');
select is(
  (select billing_day::integer from public.charges
    where client_service_id = current_setting('test.service')::uuid and status = 'pending'),
  31,
  'A cobrança de fevereiro continua na série do dia 31'
);
select is(pg_temp.pay_pending(), '2026-03-31', 'Fevereiro pago volta para o dia 31');
select is(pg_temp.pay_pending(), '2026-04-30', 'Março pago agenda o fim de abril');
select is(pg_temp.pay_pending(), '2026-05-31', 'Abril pago volta para o dia 31');
select is(
  (select next_due_date::text from public.client_services
    where id = current_setting('test.service')::uuid),
  '2026-05-31',
  'O próximo vencimento do serviço acompanha a série'
);

-- Salvar a cobrança sem mexer na data não recomeça a série; remarcar recomeça.
select lives_ok(
  $$update public.charges set due_date = due_date, description = 'Mensalidade de maio'
    where client_service_id = current_setting('test.service')::uuid and status = 'pending'$$,
  'Edita a cobrança mantendo o vencimento'
);
select is(pg_temp.pay_pending(), '2026-06-30', 'A edição sem mudar a data preserva o dia 31');
select lives_ok(
  $$update public.charges set due_date = date '2026-06-28'
    where client_service_id = current_setting('test.service')::uuid and status = 'pending'$$,
  'Remarca a cobrança para o dia 28'
);
select is(pg_temp.pay_pending(), '2026-07-28', 'A data remarcada passa a ser o dia da série');

-- Ciclo reposto ao salvar o serviço herda a série, mesmo sem cobrança pendente.
reset role;
delete from public.charges
where client_service_id = current_setting('test.service')::uuid
  and due_date > date '2026-03-31';
insert into public.charges (
  workspace_id, client_id, client_service_id, description, due_date, company_revenue, status
) values (
  current_setting('test.workspace')::uuid, '89898989-0001-4898-8898-898989898989',
  current_setting('test.service')::uuid, 'Ciclo reposto', date '2026-04-30', 300, 'pending'
);
set local role authenticated;
select is(pg_temp.pay_pending(), '2026-05-31', 'O ciclo reposto no fim de abril segue o dia 31');

-- O dia da série é calculado pelo banco: ninguém o grava pela API.
select is(
  has_column_privilege('authenticated', 'public.charges', 'billing_day', 'UPDATE'),
  false,
  'authenticated não altera o dia da série da cobrança'
);
select is(
  has_column_privilege('authenticated', 'public.expenses', 'billing_day', 'UPDATE'),
  false,
  'authenticated não altera o dia da série da despesa'
);

-- Cobrança avulsa no fim do mês não herda nada.
select results_eq(
  $$with inserted as (
      insert into public.charges (workspace_id, client_id, description, due_date, company_revenue)
      values (
        current_setting('test.workspace')::uuid, '89898989-0001-4898-8898-898989898989',
        'Avulsa', date '2026-02-28', 50
      )
      returning billing_day
    ) select billing_day::integer from inserted$$,
  array[28],
  'Cobrança avulsa usa o próprio dia'
);

select * from finish();
rollback;
