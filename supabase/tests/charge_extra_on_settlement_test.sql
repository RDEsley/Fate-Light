begin;

select plan(12);

insert into auth.users (id, email)
values ('86868686-8686-4868-8868-868686868686', 'charge-extra@example.test');

select set_config('request.jwt.claim.sub', '86868686-8686-4868-8868-868686868686', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Charge Extra', 'Workspace Charge Extra',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '86868686-8686-4868-8868-868686868686'::uuid),
  true
);

reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  '86868686-0001-4868-8868-868686868686',
  current_setting('test.workspace')::uuid,
  'company',
  'Cliente Extra',
  'active'
);

insert into public.client_services (
  id, workspace_id, client_id, name, company_revenue, billing_type, start_date, next_due_date, status
) values (
  '86868686-0002-4868-8868-868686868686',
  current_setting('test.workspace')::uuid,
  '86868686-0001-4868-8868-868686868686',
  'Gestão mensal',
  1000, 'monthly',
  date '2026-01-10', date '2026-02-10', 'active'
);

insert into public.charges (
  id, workspace_id, client_id, client_service_id, description, due_date,
  company_revenue, media_budget, additional_fee, status
) values
  (
    '86868686-00aa-4868-8868-868686868686',
    current_setting('test.workspace')::uuid,
    '86868686-0001-4868-8868-868686868686',
    '86868686-0002-4868-8868-868686868686',
    'Gestão mensal · fevereiro',
    date '2026-02-10',
    1000, 0, 0, 'pending'
  ),
  (
    '86868686-00bb-4868-8868-868686868686',
    current_setting('test.workspace')::uuid,
    '86868686-0001-4868-8868-868686868686',
    null,
    'Landing page',
    date '2026-02-15',
    500, 0, 0, 'pending'
  ),
  (
    '86868686-00cc-4868-8868-868686868686',
    current_setting('test.workspace')::uuid,
    '86868686-0001-4868-8868-868686868686',
    null,
    'Consultoria',
    date '2026-02-20',
    300, 0, 0, 'pending'
  );

select set_config('request.jwt.claim.sub', '86868686-8686-4868-8868-868686868686', true);
set local role authenticated;

select lives_ok(
  $$select public.settle_charge_and_schedule_next(
      '86868686-00aa-4868-8868-868686868686'::uuid, 'Pix', date '2026-02-09',
      250.00, true, '  Comissão por aumento de vendas  '
    )$$,
  'Recebe a cobrança com um valor adicional'
);

select results_eq(
  $$select description, additional_fee::text, additional_fee_is_revenue, company_revenue::text,
      status, payment_method, client_service_id, due_date
    from public.charges
    where source_charge_id = '86868686-00aa-4868-8868-868686868686'::uuid$$,
  $$values ('Comissão por aumento de vendas'::text, '250.00'::text, true, '0.00'::text,
      'paid'::text, 'Pix'::text, null::uuid, date '2026-02-09')$$,
  'O extra vira cobrança avulsa paga, sem serviço, como adicional de receita própria'
);

select results_eq(
  $$select company_revenue::text, additional_fee::text, status
    from public.charges where id = '86868686-00aa-4868-8868-868686868686'::uuid$$,
  $$values ('1000.00'::text, '0.00'::text, 'paid'::text)$$,
  'A cobrança quitada mantém o valor original'
);

select results_eq(
  $$select (select paid_at from public.charges where source_charge_id = '86868686-00aa-4868-8868-868686868686'::uuid)
      = (select paid_at from public.charges where id = '86868686-00aa-4868-8868-868686868686'::uuid)$$,
  $$values (true)$$,
  'O extra tem a mesma data de pagamento'
);

select results_eq(
  $$select count(*)::int from public.charges
    where client_service_id = '86868686-0002-4868-8868-868686868686'::uuid
      and status = 'pending' and due_date = date '2026-03-10'$$,
  $$values (1)$$,
  'O próximo ciclo do serviço continua sendo agendado uma vez'
);

select lives_ok(
  $$select public.settle_charge_and_schedule_next(
      '86868686-00bb-4868-8868-868686868686'::uuid, 'Transferência', date '2026-02-14',
      80, false, null
    )$$,
  'Recebe outra cobrança com um extra de repasse e sem descrição'
);

select results_eq(
  $$select description, additional_fee_is_revenue
    from public.charges
    where source_charge_id = '86868686-00bb-4868-8868-868686868686'::uuid$$,
  $$values ('Valor adicional recebido'::text, false)$$,
  'Sem descrição o extra ganha um nome padrão e guarda a natureza de repasse'
);

select results_eq(
  $$select count(*)::int from public.charges
    where client_id = '86868686-0001-4868-8868-868686868686'::uuid$$,
  $$values (6)$$,
  'Sem extra não nasce cobrança adicional (3 originais, 1 ciclo, 2 extras)'
);

select throws_ok(
  $$select public.settle_charge_and_schedule_next(
      '86868686-00cc-4868-8868-868686868686'::uuid, 'Pix', null, -5, true, null
    )$$,
  '23514',
  'extra amount must be a non-negative value in cents',
  'Recusa valor adicional negativo'
);

select throws_ok(
  $$select public.settle_charge_and_schedule_next(
      '86868686-00cc-4868-8868-868686868686'::uuid, 'Pix', null, 10.005, true, null
    )$$,
  '23514',
  'extra amount must be a non-negative value in cents',
  'Recusa valor adicional com fração de centavo'
);

select throws_ok(
  $$update public.charges set source_charge_id = '86868686-00cc-4868-8868-868686868686'::uuid
    where id = '86868686-00cc-4868-8868-868686868686'::uuid$$,
  '42501',
  null,
  'O vínculo de origem não é gravado pela API'
);

select * from finish();
rollback;
