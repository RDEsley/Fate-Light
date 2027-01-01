begin;

select plan(33);

insert into auth.users (id, email)
values
  ('96969696-9696-4696-8696-969696969691', 'planning@example.test'),
  ('96969696-9696-4696-8696-969696969692', 'planning-other@example.test');

select set_config('request.jwt.claim.sub', '96969696-9696-4696-8696-969696969691', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Planning', 'Workspace Planning',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);
select set_config('test.workspace', (select id::text from public.workspaces
  where created_by = '96969696-9696-4696-8696-969696969691'::uuid), true);

insert into public.clients (workspace_id, kind, name, commercial_status)
values (current_setting('test.workspace')::uuid, 'company', 'Cliente Plano', 'active');

insert into public.charges (
  workspace_id, client_id, description, due_date, company_revenue, media_budget, additional_fee,
  status, paid_at
) select current_setting('test.workspace')::uuid, id, 'Recebida antes', current_date, 100, 0, 0,
  'paid', now() from public.clients;

select is(
  (select count(*)::integer from public.financial_position(current_setting('test.workspace')::uuid)),
  0, 'Sem saldo informado não há posição'
);
select is(
  public.start_financial_plan(
    current_setting('test.workspace')::uuid, 1000, 200, (now() at time zone 'America/Sao_Paulo')::date,
    'balanced', 500, 300
  ) ->> 'status', 'started', 'Começa o plano'
);
select is(
  public.start_financial_plan(
    current_setting('test.workspace')::uuid, 9999, 0, current_date, 'growth'
  ) ->> 'status', 'exists', 'Começar de novo não sobrescreve'
);
select results_eq(
  $$select balance, third_party, separated, available
    from public.financial_position(current_setting('test.workspace')::uuid)$$,
  $$values (1000::numeric, 200::numeric, 0::numeric, 800::numeric)$$,
  'O que já estava registrado no dia não soma de novo, e terceiros saem do disponível'
);

insert into public.charges (
  workspace_id, client_id, description, due_date, company_revenue, media_budget, additional_fee,
  additional_fee_is_revenue, status, paid_at
) select current_setting('test.workspace')::uuid, id, 'Com verba', current_date, 300, 150, 50,
  false, 'paid', now() from public.clients;
select results_eq(
  $$select received, balance, third_party, available
    from public.financial_position(current_setting('test.workspace')::uuid)$$,
  $$values (500::numeric, 1500::numeric, 400::numeric, 1100::numeric)$$,
  'Verba de mídia e repasse entram no saldo e nunca no disponível'
);

select is(
  public.release_third_party_money(
    current_setting('test.workspace')::uuid, '11111111-1111-4111-8111-111111111111', 100
  ) ->> 'status', 'released', 'Registra verba usada'
);
select is(
  public.release_third_party_money(
    current_setting('test.workspace')::uuid, '11111111-1111-4111-8111-111111111111', 100
  ) ->> 'repeated', 'true', 'Repetir o envio não baixa a verba duas vezes'
);
select results_eq(
  $$select balance, third_party, available
    from public.financial_position(current_setting('test.workspace')::uuid)$$,
  $$values (1400::numeric, 300::numeric, 1100::numeric)$$,
  'A verba usada sai do saldo sem mudar o disponível'
);
select is(
  public.release_third_party_money(current_setting('test.workspace')::uuid, gen_random_uuid(), 301)
    ->> 'status', 'insufficient', 'Não baixa mais verba do que há'
);

select set_config('test.' || kind, id::text, true) from public.money_destinations;
select is(
  public.separate_money(
    current_setting('test.workspace')::uuid, '22222222-2222-4222-8222-222222222222',
    jsonb_build_array(
      jsonb_build_object('destination_id', current_setting('test.bills'), 'amount', 200),
      jsonb_build_object('destination_id', current_setting('test.living'), 'amount', 100),
      jsonb_build_object('destination_id', current_setting('test.reserve'), 'amount', 300.01)
    ), 1100
  ) ->> 'status', 'separated', 'Separa em uma transação'
);
select is(
  public.separate_money(
    current_setting('test.workspace')::uuid, '22222222-2222-4222-8222-222222222222',
    jsonb_build_array(
      jsonb_build_object('destination_id', current_setting('test.bills'), 'amount', 200)
    ), 1100
  ) ->> 'repeated', 'true', 'Repetir o envio devolve a mesma separação'
);
select results_eq(
  $$select balance, separated, available
    from public.financial_position(current_setting('test.workspace')::uuid)$$,
  $$values (1400::numeric, 600.01::numeric, 499.99::numeric)$$,
  'Separar não muda o saldo'
);
select results_eq(
  $$select (select count(*)::integer from public.expenses),
    (select sum(company_revenue) from public.charges)$$,
  $$values (0, 400::numeric)$$,
  'Separar não cria despesa nem receita'
);
select is(
  public.separate_money(
    current_setting('test.workspace')::uuid, gen_random_uuid(), jsonb_build_array(
      jsonb_build_object('destination_id', current_setting('test.reserve'), 'amount', 500))
  ) ->> 'status', 'insufficient', 'Não separa mais do que o disponível'
);
select is(
  public.separate_money(
    current_setting('test.workspace')::uuid, gen_random_uuid(), jsonb_build_array(
      jsonb_build_object('destination_id', current_setting('test.reserve'), 'amount', -300.02))
  ) ->> 'status', 'destination_short', 'Nenhum destino fica negativo'
);
select throws_ok(
  $$update public.money_destinations set balance = 10$$, '42501', null,
  'O saldo do destino não é editado direto'
);
select throws_ok(
  $$insert into public.money_destinations (workspace_id, kind, name)
    values (current_setting('test.workspace')::uuid, 'reserve', 'Outra reserva')$$, null, null,
  'Só objetivos são criados à mão'
);

insert into public.debts (
  workspace_id, name, initial_balance, balance, monthly_rate, installment, due_day
) values (current_setting('test.workspace')::uuid, 'Empréstimo', 1000, 1000, 2, 250, 10);
select set_config('test.debt', (select id::text from public.debts), true);
select is(
  public.create_debt_expense(current_setting('test.debt')::uuid, 250, current_date, true) ->> 'status',
  'created', 'Cria a despesa da parcela'
);
select is(
  public.create_debt_expense(current_setting('test.debt')::uuid, 250, current_date, true) ->> 'status',
  'exists', 'Não cria a mesma parcela duas vezes'
);
select set_config('test.expense', (select id::text from public.expenses), true);
select lives_ok(
  $$select public.settle_expense_and_schedule_next(current_setting('test.expense')::uuid)$$,
  'Paga a parcela pela baixa normal'
);
select results_eq(
  $$select debt.balance, payment.interest, payment.principal
    from public.debts as debt join public.debt_payments as payment on payment.debt_id = debt.id$$,
  $$values (770::numeric, 20::numeric, 230::numeric)$$,
  'O pagamento abate o saldo devedor depois dos juros do mês'
);
select is(
  (select count(*)::integer from public.expenses where debt_id is not null), 2,
  'A próxima parcela herda a dívida'
);
select results_eq(
  $$select kind, balance from public.money_destinations where kind in ('bills', 'living') order by 1$$,
  $$values ('bills'::text, 0::numeric), ('living'::text, 50::numeric)$$,
  'A conta paga usa o que estava separado: contas primeiro, gasto mensal depois'
);
select results_eq(
  $$select balance, separated, available
    from public.financial_position(current_setting('test.workspace')::uuid)$$,
  $$values (1150::numeric, 350.01::numeric, 499.99::numeric)$$,
  'Pagar com o que estava separado não desconta do disponível outra vez'
);
select is(
  public.undo_money_distribution((select id from public.money_distributions)) ->> 'status',
  'has_later_movement', 'Não desfaz quando um pagamento já usou o valor'
);
select is(
  public.separate_money(
    current_setting('test.workspace')::uuid, '33333333-3333-4333-8333-333333333333',
    jsonb_build_array(
      jsonb_build_object('destination_id', current_setting('test.investment'), 'amount', 0.01))
  ) ->> 'status', 'separated', 'Guarda um centavo'
);
select is(
  public.undo_money_distribution((select id from public.money_distributions where kind = 'deposit'))
    ->> 'status', 'undone', 'Desfaz a separação sem movimento posterior'
);
select is(
  (select balance from public.money_destinations where kind = 'investment'), 0::numeric,
  'O valor volta a ficar livre'
);

reset role;
update public.expenses set status = 'pending', paid_at = null
where id = current_setting('test.expense')::uuid;
set local role authenticated;
select results_eq(
  $$select (select balance from public.debts), (select sum(balance) from public.money_destinations)$$,
  $$values (1000::numeric, 600.01::numeric)$$,
  'Reabrir a despesa devolve o destino e o saldo devedor'
);

select lives_ok(
  $$select public.record_balance_check(
    current_setting('test.workspace')::uuid, 2000, 0, current_date)$$,
  'Confere o saldo'
);

select set_config('request.jwt.claim.sub', '96969696-9696-4696-8696-969696969692', true);
select results_eq(
  $$select (select count(*)::integer from public.money_destinations)
    + (select count(*)::integer from public.debts)
    + (select count(*)::integer from public.balance_checks)
    + (select count(*)::integer
        from public.financial_position(current_setting('test.workspace')::uuid))$$,
  $$values (0)$$,
  'Outro workspace não lê nada'
);
select throws_ok(
  $$select public.separate_money(
    current_setting('test.workspace')::uuid, gen_random_uuid(), jsonb_build_array(
      jsonb_build_object('destination_id', current_setting('test.reserve'), 'amount', 1)))$$,
  '42501', null, 'Outro workspace não separa dinheiro'
);

select * from finish();
rollback;
