begin;

select plan(19);

insert into auth.users (id, email)
values
  ('95959595-9595-4595-8595-959595959591', 'own-products@example.test'),
  ('95959595-9595-4595-8595-959595959592', 'own-products-other@example.test');

select set_config('request.jwt.claim.sub', '95959595-9595-4595-8595-959595959591', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Products', 'Workspace Products',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '95959595-9595-4595-8595-959595959591'::uuid),
  true
);

insert into public.own_products (workspace_id, name, kind, payment_day)
values (current_setting('test.workspace')::uuid, 'Sistema X', 'system', 10);
select set_config('test.product', (select id::text from public.own_products), true);

insert into public.own_product_skips (workspace_id, product_id, month)
values (
  current_setting('test.workspace')::uuid, current_setting('test.product')::uuid, date '2026-03-01'
);

select lives_ok(
  $$select public.register_product_revenue(
    current_setting('test.product')::uuid, 1234.56, date '2026-04-02', date '2026-03-15', 'Pix'
  )$$,
  'Registra um recebimento'
);

select results_eq(
  $$select status, client_id is null, company_revenue, gross_total, product_month, description
    from public.charges$$,
  $$values ('paid'::text, true, 1234.56::numeric, 1234.56::numeric, date '2026-03-01',
    'Receita de 03/2026'::text)$$,
  'Nasce paga, como receita própria, no mês de referência'
);

select is(
  (select count(*)::integer from public.own_product_skips),
  0,
  'Registrar a receita desfaz o "sem receita" daquele mês'
);

select throws_ok(
  $$select public.register_product_revenue(
    current_setting('test.product')::uuid, 0, date '2026-04-02'
  )$$,
  '23514',
  null,
  'Não registra valor zero'
);

select throws_ok(
  $$select public.register_product_revenue(
    current_setting('test.product')::uuid, 10, current_date + 5
  )$$,
  '23514',
  null,
  'Nem recebimento no futuro'
);

select throws_ok(
  $$insert into public.charges (workspace_id, description, due_date, company_revenue, media_budget,
      additional_fee)
    values (current_setting('test.workspace')::uuid, 'Sem dono', date '2026-04-02', 10, 0, 0)$$,
  '23514',
  null,
  'Cobrança sem cliente nem produto é recusada'
);

select throws_ok(
  $$delete from public.own_products$$,
  null,
  null,
  'Produto com receita não é apagado'
);

insert into public.clients (workspace_id, kind, name, commercial_status)
values (current_setting('test.workspace')::uuid, 'company', 'A própria empresa', 'active');
select set_config('test.client', (select id::text from public.clients), true);

insert into public.charges (workspace_id, client_id, description, due_date, company_revenue,
  media_budget, additional_fee, status, paid_at, payment_method)
values
  (current_setting('test.workspace')::uuid, current_setting('test.client')::uuid, 'Receita antiga',
    date '2026-01-10', 500, 0, 0, 'paid', timestamptz '2026-01-10 12:00+00', 'Pix'),
  (current_setting('test.workspace')::uuid, current_setting('test.client')::uuid, 'Com verba',
    date '2026-01-11', 500, 300, 0, 'paid', timestamptz '2026-01-11 12:00+00', 'Pix');

select public.create_expense_with_recurrence(
  'Servidor do sistema', 'hosting', 80, date '2026-01-05', 'fixed', 'pending',
  current_setting('test.client')::uuid, null, true
);

select throws_ok(
  $$select public.move_client_records_to_product(
    current_setting('test.client')::uuid, current_setting('test.product')::uuid,
    (select array_agg(id) from public.charges where client_id is not null), '{}'
  )$$,
  '23514',
  null,
  'Cobrança com verba de terceiros não se move, e nada muda pela metade'
);

select is(
  (select count(*)::integer from public.charges where client_id is not null),
  2,
  'Depois da recusa, tudo continua no cliente'
);

select lives_ok(
  $$select public.move_client_records_to_product(
    current_setting('test.client')::uuid, current_setting('test.product')::uuid,
    (select array_agg(id) from public.charges where description = 'Receita antiga'),
    (select array_agg(id) from public.expenses)
  )$$,
  'Move só o que foi escolhido'
);

select results_eq(
  $$select company_revenue, paid_at, product_month from public.charges
    where description = 'Receita antiga'$$,
  $$values (500::numeric, timestamptz '2026-01-10 12:00+00', date '2026-01-01')$$,
  'Valor e data do pagamento não mudam'
);

select public.settle_expense_and_schedule_next((select id from public.expenses));

select is(
  (select count(*)::integer from public.expenses
    where product_id = current_setting('test.product')::uuid),
  2,
  'A próxima despesa da série herda o produto'
);

select results_eq(
  $$select received from public.assistant_month_summary(
    current_setting('test.workspace')::uuid, date '2026-04-01', date '2026-04-30', date '2026-04-30'
  )$$,
  $$values (1234.56::numeric)$$,
  'O recebimento conta na receita própria do mês'
);

select is(
  (select count(*)::integer from public.activity_events where entity_type = 'product'),
  1,
  'O cadastro entra no histórico'
);

select set_config('request.jwt.claim.sub', '95959595-9595-4595-8595-959595959592', true);
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Other Products', 'Other Workspace Products',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace vizinho'
);

select is(
  (select count(*)::integer from public.own_products),
  0,
  'Outro workspace não vê o produto'
);

select throws_ok(
  $$select public.register_product_revenue(
    current_setting('test.product')::uuid, 10, date '2026-04-02'
  )$$,
  '42501',
  null,
  'Nem registra receita nele'
);

select set_config('request.jwt.claim.sub', '95959595-9595-4595-8595-959595959591', true);
select public.reset_current_workspace_operational_data('EXCLUIR TUDO');
select is(
  (select count(*)::integer from public.own_products),
  0,
  'Excluir tudo apaga os produtos'
);

select * from finish();
rollback;
