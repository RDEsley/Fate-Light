begin;

select plan(9);

insert into auth.users (id, email)
values
  ('87878787-8787-4878-8878-878787878787', 'paid-date@example.test'),
  ('87878787-8787-4878-8878-000000000002', 'paid-date-other@example.test');

select set_config('request.jwt.claim.sub', '87878787-8787-4878-8878-878787878787', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Paid Date', 'Workspace Paid Date',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '87878787-8787-4878-8878-878787878787'::uuid),
  true
);

reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  '87878787-0001-4878-8878-878787878787',
  current_setting('test.workspace')::uuid,
  'company',
  'Cliente Data Paga',
  'active'
);

insert into public.charges (
  id, workspace_id, client_id, description, due_date,
  company_revenue, media_budget, additional_fee, status
) values
  (
    '87878787-00aa-4878-8878-878787878787',
    current_setting('test.workspace')::uuid,
    '87878787-0001-4878-8878-878787878787',
    'Site institucional',
    date '2026-02-10',
    1000, 0, 0, 'pending'
  ),
  (
    '87878787-00bb-4878-8878-878787878787',
    current_setting('test.workspace')::uuid,
    '87878787-0001-4878-8878-878787878787',
    'Ainda pendente',
    date '2026-02-20',
    300, 0, 0, 'pending'
  );

select set_config('request.jwt.claim.sub', '87878787-8787-4878-8878-878787878787', true);
set local role authenticated;

select lives_ok(
  $$select public.settle_charge_and_schedule_next(
      '87878787-00aa-4878-8878-878787878787'::uuid, 'Pix', date '2026-02-12', 150, true, null
    )$$,
  'Recebe a cobrança, com um extra, numa data errada'
);

select lives_ok(
  $$select public.correct_charge_payment_date(
      '87878787-00aa-4878-8878-878787878787'::uuid, date '2026-02-09'
    )$$,
  'Corrige a data do pagamento'
);

select results_eq(
  $$select (paid_at at time zone 'UTC')::date, status, payment_method, company_revenue::text,
      due_date
    from public.charges where id = '87878787-00aa-4878-8878-878787878787'::uuid$$,
  $$values (date '2026-02-09', 'paid'::text, 'Pix'::text, '1000.00'::text, date '2026-02-10')$$,
  'Só a data do pagamento muda: valor, forma e vencimento continuam'
);

select results_eq(
  $$select (paid_at at time zone 'UTC')::date, due_date
    from public.charges where source_charge_id = '87878787-00aa-4878-8878-878787878787'::uuid$$,
  $$values (date '2026-02-09', date '2026-02-09')$$,
  'O valor adicional recebido junto acompanha a nova data'
);

select throws_ok(
  $$select public.correct_charge_payment_date(
      '87878787-00aa-4878-8878-878787878787'::uuid, current_date + 5
    )$$,
  '23514',
  'payment date cannot be in the future',
  'Recusa data de pagamento no futuro'
);

select throws_ok(
  $$select public.correct_charge_payment_date(
      '87878787-00bb-4878-8878-878787878787'::uuid, date '2026-02-09'
    )$$,
  '42501',
  'paid workspace charge required',
  'Cobrança pendente é quitada pela baixa, não por esta correção'
);

select throws_ok(
  $$update public.charges set paid_at = now() - interval '3 days'
    where id = '87878787-00aa-4878-8878-878787878787'::uuid$$,
  '42501',
  null,
  'A escrita direta pela API continua travada'
);

select set_config('request.jwt.claim.sub', '87878787-8787-4878-8878-000000000002', true);

select throws_ok(
  $$select public.correct_charge_payment_date(
      '87878787-00aa-4878-8878-878787878787'::uuid, date '2026-02-08'
    )$$,
  '42501',
  'paid workspace charge required',
  'Outra conta não corrige cobrança de um workspace alheio'
);

select * from finish();
rollback;
