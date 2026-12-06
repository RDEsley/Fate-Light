begin;

select plan(6);

insert into auth.users (id, email)
values ('96969696-9696-4969-8969-969696969696', 'directory-today@example.test');

select set_config('request.jwt.claim.sub', '96969696-9696-4969-8969-969696969696', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Owner Lista Fuso', 'Workspace Lista Fuso',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria o workspace de teste'
);

reset role;
-- Um fuso em que o dia local difere do dia em UTC agora: adiantado depois das 11h UTC,
-- atrasado antes. Assim o teste reprova a view antiga (current_date) a qualquer hora.
update public.workspaces
set timezone = case
  when extract(hour from now() at time zone 'UTC') >= 11 then 'Pacific/Kiritimati'
  else 'Pacific/Pago_Pago'
end
where created_by = '96969696-9696-4969-8969-969696969696'::uuid;

select set_config(
  'test.today',
  (select (now() at time zone timezone)::date::text from public.workspaces
    where created_by = '96969696-9696-4969-8969-969696969696'::uuid),
  true
);

insert into public.clients (id, workspace_id, kind, name, commercial_status)
select '96969696-0001-4969-8969-969696969696', id, 'company', 'Cliente do fuso', 'active'
from public.workspaces where created_by = '96969696-9696-4969-8969-969696969696'::uuid;

insert into public.charges (
  workspace_id, client_id, description, due_date, company_revenue, media_budget,
  additional_fee, additional_fee_is_revenue, status, paid_at, payment_method
)
select client.workspace_id, client.id, item.description, item.due_date, item.revenue,
  item.media, item.fee, item.fee_is_revenue, item.status, item.paid_at, item.method
from public.clients as client
cross join (values
  -- Vence hoje no fuso do workspace: ainda não está vencida.
  ('Vence hoje', current_setting('test.today')::date, 100::numeric, 0::numeric, 0::numeric,
    true, 'pending', null::timestamptz, null::text),
  -- Venceu ontem no fuso do workspace: vencida, com verba de mídia no bruto.
  ('Venceu ontem', current_setting('test.today')::date - 1, 300::numeric, 200::numeric,
    0::numeric, true, 'pending', null::timestamptz, null::text),
  -- Paga com adicional declarado como receita: 100 + 50 de receita própria.
  ('Paga com adicional', current_setting('test.today')::date - 10, 100::numeric, 0::numeric,
    50::numeric, true, 'paid', now(), 'Pix'),
  -- Paga com adicional como repasse: só os 80 próprios são receita.
  ('Paga com repasse', current_setting('test.today')::date - 20, 80::numeric, 0::numeric,
    40::numeric, false, 'paid', now(), 'Pix')
) as item (description, due_date, revenue, media, fee, fee_is_revenue, status, paid_at, method)
where client.id = '96969696-0001-4969-8969-969696969696'::uuid;

insert into public.domains (workspace_id, client_id, domain, expires_on, payment_responsibility)
select workspace_id, id, 'fuso-a-vencer.example', current_setting('test.today')::date + 30,
  'Agência'
from public.clients where id = '96969696-0001-4969-8969-969696969696'::uuid;

set local role authenticated;

select is(
  (select overdue_charges from public.client_directory
    where id = '96969696-0001-4969-8969-969696969696'::uuid),
  1::bigint,
  'Só a cobrança vencida no dia do fuso do workspace conta como vencida'
);

select is(
  (select overdue_amount from public.client_directory
    where id = '96969696-0001-4969-8969-969696969696'::uuid),
  500.00::numeric,
  'O valor em atraso é o bruto da cobrança vencida, com a verba de mídia'
);

select is(
  (select lifetime_revenue from public.client_directory
    where id = '96969696-0001-4969-8969-969696969696'::uuid),
  230.00::numeric,
  'A receita do cliente inclui o adicional como receita e deixa o repasse de fora (ADR-0018)'
);

select is(
  (select expiring_domains from public.client_directory
    where id = '96969696-0001-4969-8969-969696969696'::uuid),
  1::bigint,
  'Domínio que vence em 30 dias no fuso do workspace conta como a vencer'
);

reset role;
update public.charges set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Teste'
where client_id = '96969696-0001-4969-8969-969696969696'::uuid and description = 'Venceu ontem';
set local role authenticated;

select is(
  (select overdue_amount from public.client_directory
    where id = '96969696-0001-4969-8969-969696969696'::uuid),
  0.00::numeric,
  'Sem cobrança vencida, o valor em atraso volta a zero'
);

select * from finish();
rollback;
