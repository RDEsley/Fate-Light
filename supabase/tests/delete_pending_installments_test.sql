begin;

select plan(14);

insert into auth.users (id, email)
values
  ('90909090-9090-4909-8909-909090909090', 'installments@example.test'),
  ('90909090-9090-4909-8909-000000000002', 'installments-other@example.test');

select set_config('request.jwt.claim.sub', '90909090-9090-4909-8909-909090909090', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Installments', 'Workspace Installments',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

select set_config(
  'test.workspace',
  (select id::text from public.workspaces
    where created_by = '90909090-9090-4909-8909-909090909090'::uuid),
  true
);

reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
values (
  '90909090-0001-4909-8909-909090909090',
  current_setting('test.workspace')::uuid,
  'company', 'Cliente parcelado', 'active'
);
set local role authenticated;

-- Duas vendas parceladas e um serviço mensal.
select public.apply_service_to_client(
  '90909090-0001-4909-8909-909090909090'::uuid, null,
  'Projeto desfeito', null,
  1000, 'none', 0, 0, 0, true,
  'single', current_date, current_date, 4,
  null, null, null, null, null
);
select public.apply_service_to_client(
  '90909090-0001-4909-8909-909090909090'::uuid, null,
  'Projeto pela metade', null,
  900, 'none', 0, 0, 0, true,
  'single', current_date, current_date, 3,
  null, null, null, null, null
);
select public.apply_service_to_client(
  '90909090-0001-4909-8909-909090909090'::uuid, null,
  'Gestão mensal', null,
  500, 'none', 0, 0, 0, true,
  'monthly', current_date, current_date, 1,
  null, null, null, null, null
);

-- Outro dono não apaga nada do workspace alheio.
select set_config('request.jwt.claim.sub', '90909090-9090-4909-8909-000000000002', true);
select results_eq(
  $$select public.delete_pending_installments(
      (select id from public.charges where description = 'Projeto desfeito · parcela 2/4')
    ) ->> 'status'$$,
  $$values ('not_found'::text)$$,
  'Quem não é dono não enxerga a parcela'
);
select set_config('request.jwt.claim.sub', '90909090-9090-4909-8909-909090909090', true);

select results_eq(
  $$select public.delete_pending_installments(
      (select id from public.charges where description = 'Gestão mensal')
    ) ->> 'status'$$,
  $$values ('blocked'::text)$$,
  'Ciclo de serviço recorrente não é parcela'
);

select results_eq(
  $$select public.delete_pending_installments(
      (select id from public.charges where description = 'Projeto desfeito · parcela 3/4')
    )$$,
  $$values ('{"status": "deleted", "deleted": 4, "service_removed": true}'::jsonb)$$,
  'Sem nada pago, as quatro parcelas e o serviço saem juntos'
);

select results_eq(
  $$select count(*)::int from public.client_services where name = 'Projeto desfeito'$$,
  $$values (0)$$,
  'O serviço sem cobrança nenhuma foi removido'
);

-- Na outra venda, a primeira parcela já foi paga.
select public.settle_charge_and_schedule_next(
  (select id from public.charges where description = 'Projeto pela metade · parcela 1/3'),
  'Pix', current_date
);

select results_eq(
  $$select public.delete_pending_installments(
      (select id from public.charges where description = 'Projeto pela metade · parcela 1/3')
    ) ->> 'status'$$,
  $$values ('blocked'::text)$$,
  'A partir de uma parcela paga nada é excluído'
);

select results_eq(
  $$select public.delete_pending_installments(
      (select id from public.charges where description = 'Projeto pela metade · parcela 2/3')
    )$$,
  $$values ('{"status": "deleted", "deleted": 2, "service_removed": false}'::jsonb)$$,
  'Só as pendentes saem quando há parcela paga'
);

select results_eq(
  $$select description, status from public.charges
    where description like 'Projeto pela metade%'$$,
  $$values ('Projeto pela metade · parcela 1/3'::text, 'paid'::text)$$,
  'A parcela paga continua no histórico'
);

select results_eq(
  $$select count(*)::int from public.client_services where name = 'Projeto pela metade'$$,
  $$values (1)$$,
  'O serviço com histórico pago continua'
);

select results_eq(
  $$select count(*)::int from public.charges where description = 'Gestão mensal'$$,
  $$values (1)$$,
  'O serviço mensal não foi tocado'
);

-- Venda única que ficou sem cobrança nenhuma volta a ser cobrável.
select public.apply_service_to_client(
  '90909090-0001-4909-8909-909090909090'::uuid, null,
  'Site órfão', null,
  700, 'none', 0, 0, 0, true,
  'single', date '2025-01-10', date '2025-01-10', 2,
  null, null, null, null, null
);
reset role;
delete from public.charges where description like 'Site órfão%';
set local role authenticated;

select results_eq(
  $$select public.restore_single_service_charges(
      (select id from public.client_services where name = 'Site órfão')
    )$$,
  $$values ('restored'::text)$$,
  'Recria as parcelas do serviço sem cobrança'
);

select results_eq(
  $$select description, due_date, company_revenue from public.charges
    where description like 'Site órfão%' order by due_date$$,
  $$values ('Site órfão · parcela 1/2'::text, date '2025-01-10', 350.00::numeric),
           ('Site órfão · parcela 2/2'::text, date '2025-02-10', 350.00::numeric)$$,
  'As parcelas partem do próximo vencimento, com o mesmo rateio'
);

select results_eq(
  $$select public.restore_single_service_charges(
      (select id from public.client_services where name = 'Site órfão')
    )$$,
  $$values ('blocked'::text)$$,
  'Com parcela pendente, nada é recriado'
);

select results_eq(
  $$select public.restore_single_service_charges(
      (select id from public.client_services where name = 'Gestão mensal')
    )$$,
  $$values ('blocked'::text)$$,
  'Serviço recorrente usa o próprio caminho de reposição'
);

select * from finish();
rollback;
