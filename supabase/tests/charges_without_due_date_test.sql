begin;

select plan(11);

insert into auth.users (id, email)
values ('89898989-8989-4898-8898-898989898989', 'undated@example.test');

select set_config('request.jwt.claim.sub', '89898989-8989-4898-8898-898989898989', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Undated', 'Workspace Undated',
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
  'company', 'Cliente sem data', 'active'
);
set local role authenticated;

select lives_ok(
  $$insert into public.charges (
      workspace_id, client_id, description, due_date,
      company_revenue, media_budget, additional_fee, status
    ) values (
      current_setting('test.workspace')::uuid,
      '89898989-0001-4898-8898-898989898989', 'Segunda etapa do projeto', null,
      800, 0, 0, 'pending'
    )$$,
  'O dono cria uma cobrança avulsa sem data prevista'
);

select throws_ok(
  $$insert into public.charges (
      workspace_id, client_id, description, due_date,
      company_revenue, media_budget, additional_fee, status, paid_at, payment_method
    ) values (
      current_setting('test.workspace')::uuid, '89898989-0001-4898-8898-898989898989',
      'Paga sem data', null, 100, 0, 0, 'paid', now(), 'Pix'
    )$$,
  '23514',
  null,
  'Cobrança paga sempre tem vencimento'
);

-- Venda parcelada em três vezes e um serviço mensal.
select lives_ok(
  $$select public.apply_service_to_client(
    '89898989-0001-4898-8898-898989898989'::uuid, null,
    'Site em parcelas', null,
    1500, 'none', 0, 0, 0, true,
    'single', current_date, current_date, 3,
    null, null, null, null, null
  )$$,
  'Aplica um serviço parcelado em três vezes'
);

select lives_ok(
  $$select public.apply_service_to_client(
    '89898989-0001-4898-8898-898989898989'::uuid, null,
    'Gestão mensal', null,
    1000, 'none', 0, 0, 0, true,
    'monthly', current_date, current_date, 1,
    null, null, null, null, null
  )$$,
  'Aplica um serviço mensal'
);

select lives_ok(
  $$update public.charges set due_date = null
    where description = 'Site em parcelas · parcela 2/3'$$,
  'A parcela de uma venda única pode ficar sem data'
);

select results_eq(
  $$select due_date is null, billing_day is null from public.charges
    where description = 'Site em parcelas · parcela 2/3'$$,
  $$values (true, true)$$,
  'A parcela fica sem vencimento e sem dia da série'
);

select throws_ok(
  $$update public.charges set due_date = null
    where description = 'Gestão mensal'$$,
  '23514',
  'recurring service charge requires a due date',
  'O ciclo de um serviço recorrente precisa de data'
);

-- Quitação: o vencimento passa a ser o dia do pagamento.
select lives_ok(
  $$select public.settle_charge_and_schedule_next(
      (select id from public.charges where description = 'Segunda etapa do projeto'), 'Pix', current_date - 2
    )$$,
  'Recebe a cobrança sem data'
);

select results_eq(
  $$select status, due_date, (paid_at at time zone 'UTC')::date from public.charges
    where description = 'Segunda etapa do projeto'$$,
  $$values ('paid'::text, current_date - 2, current_date - 2)$$,
  'Paga, ela adota a data do pagamento como vencimento'
);

select lives_ok(
  $$select public.settle_charge_and_schedule_next(
      (select id from public.charges where description = 'Site em parcelas · parcela 2/3'),
      'Pix', current_date
    )$$,
  'Recebe a parcela sem data sem mexer nas outras'
);

select * from finish();
rollback;
