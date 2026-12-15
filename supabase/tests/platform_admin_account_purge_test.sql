begin;

select plan(8);

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'purge-admin@example.test'),
  ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'purge-user@example.test');

select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', true);
set local role authenticated;
select * from public.bootstrap_identity_workspace(
  'Admin Pessoa', 'Workspace Admin',
  array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
);
select set_config('request.jwt.claim.sub', 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', true);
select * from public.bootstrap_identity_workspace(
  'Usuario Comum', 'Workspace Comum',
  array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
);

-- Registros com FKs restritivas entre si: cliente e despesa ligada a ele.
reset role;
insert into public.clients (id, workspace_id, kind, name, commercial_status)
select 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', workspace.id, 'company', 'Cliente Apagado', 'active'
from public.workspaces as workspace where workspace.created_by = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
insert into public.expenses (workspace_id, client_id, description, category, amount, due_date, status, expense_type)
select workspace.id, 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'Despesa apagada', 'other', 10, current_date, 'pending', 'variable'
from public.workspaces as workspace where workspace.created_by = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';

set local role authenticated;
select throws_ok(
  $$select public.admin_purge_account('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'tentativa')$$,
  '42501',
  'platform admin required',
  'Conta comum não apaga ninguém'
);

reset role;
select public.grant_platform_admin('purge-admin@example.test');
select set_config('request.jwt.claim.sub', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', true);
set local role authenticated;

select throws_ok(
  $$select public.admin_purge_account('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'limpeza')$$,
  '23514',
  'platform admin cannot delete own account',
  'Administrador não apaga a própria conta'
);
select throws_ok(
  $$select public.admin_purge_account('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', '')$$,
  '23514',
  'reason must have 3 to 500 characters',
  'Motivo obrigatório'
);
select is(
  (public.admin_purge_account('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'Pedido do titular') ->> 'workspaces'),
  '1',
  'Apaga a empresa da conta'
);

reset role;
select is(
  (select count(*) from public.workspaces where created_by = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'),
  0::bigint,
  'Empresa removida'
);
select is(
  (select count(*) from public.clients where id = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'),
  0::bigint,
  'Registros da empresa removidos'
);
select is(
  (select count(*) from public.workspaces where created_by = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'),
  1::bigint,
  'Outras empresas ficam intactas'
);
select is(
  (select count(*) from private.platform_admin_audit_events
    where target_user_id = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2' and action = 'user_deleted'),
  1::bigint,
  'A exclusão fica na auditoria da plataforma'
);

select * from finish();
rollback;
