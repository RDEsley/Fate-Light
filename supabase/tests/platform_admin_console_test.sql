begin;

select plan(25);

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'platform-admin@example.test'),
  ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'platform-user@example.test'),
  ('c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', 'platform-onboarding@example.test');

-- Os dois primeiros terminam o cadastro; o terceiro fica sem perfil (onboarding).
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', true);
set local role authenticated;
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Admin Pessoa', 'Workspace Admin',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria a conta do administrador'
);
select set_config('request.jwt.claim.sub', 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', true);
select lives_ok(
  $$select * from public.bootstrap_identity_workspace(
    'Usuario Comum', 'Workspace Comum',
    array['20000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid]
  )$$,
  'Cria a conta comum'
);

select ok(
  not has_function_privilege('authenticated', 'public.grant_platform_admin(text)', 'execute'),
  'Usuário autenticado não concede administração'
);
select ok(
  has_function_privilege('service_role', 'public.grant_platform_admin(text)', 'execute'),
  'Só a chave secreta concede administração'
);

select is(public.is_platform_admin(), false, 'Conta comum não é administradora');
select throws_ok(
  $$select * from public.admin_list_users()$$,
  '42501',
  'platform admin required',
  'Conta comum não lista usuários'
);
select throws_ok(
  $$select public.admin_set_account_status(
    'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'suspended', 'tentativa'
  )$$,
  '42501',
  'platform admin required',
  'Conta comum não bloqueia ninguém'
);

reset role;
select is(
  public.grant_platform_admin('PLATFORM-ADMIN@example.test'),
  'granted',
  'Concede pelo e-mail, sem diferenciar maiúsculas'
);
select is(public.grant_platform_admin('ninguem@example.test'), 'not_found', 'E-mail desconhecido');

select set_config('request.jwt.claim.sub', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', true);
set local role authenticated;

select is(public.is_platform_admin(), true, 'Administrador se reconhece');
select results_eq(
  $$select email, account_status, workspace_name, clients_count, is_platform_admin
    from public.admin_list_users()
    where email like 'platform-%' order by email$$,
  $$values
    ('platform-admin@example.test'::text, 'active'::text, 'Workspace Admin'::text, 0::bigint, true),
    ('platform-onboarding@example.test', 'onboarding', null, 0::bigint, false),
    ('platform-user@example.test', 'active', 'Workspace Comum', 0::bigint, false)$$,
  'Lista contas com estado, empresa e uso agregado'
);

select throws_ok(
  $$select public.admin_set_account_status(
    'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'suspended', ''
  )$$,
  '23514',
  'reason must have 3 to 500 characters',
  'Bloquear exige motivo'
);
select throws_ok(
  $$select public.admin_set_account_status(
    'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'suspended', 'teste de bloqueio'
  )$$,
  '23514',
  'platform admin cannot change own status',
  'Administrador não bloqueia a si mesmo'
);
select is(
  public.admin_set_account_status(
    'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'suspended', 'Pagamento em atraso'
  ),
  'updated',
  'Bloqueia a conta comum'
);
select is(
  public.admin_set_account_status(
    'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'suspended', 'Pagamento em atraso'
  ),
  'unchanged',
  'Bloquear de novo não gera evento'
);
select is(
  public.admin_set_account_status(
    'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'active', 'Pagamento regularizado'
  ),
  'updated',
  'Libera a conta comum'
);
select is(
  public.admin_update_profile(
    'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'Usuario Renomeado', '(61) 99999-0000', 'Pedido do usuário'
  ),
  'updated',
  'Edita nome e telefone'
);
select throws_ok(
  $$select public.admin_record_event(
    'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'account_suspended', 'atalho'
  )$$,
  '23514',
  'unsupported platform admin action',
  'Evento de Auth não serve de atalho para outras ações'
);
select ok(
  public.admin_record_event(
    'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'password_set', 'Usuário perdeu o acesso'
  ) is not null,
  'Registra a troca de senha'
);
select is(
  public.admin_schedule_account_deletion(
    'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'Pedido de encerramento'
  ),
  'scheduled',
  'Conta com empresa fica com exclusão agendada'
);

reset role;
select results_eq(
  $$select full_name, phone, account_status from public.profiles
    where id = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'$$,
  $$values ('Usuario Renomeado'::text, '(61) 99999-0000'::text, 'deletion_pending'::text)$$,
  'Perfil reflete edição e exclusão agendada'
);
select results_eq(
  $$select count(*) from private.account_lifecycle_requests
    where user_id = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2' and request_type = 'deletion'$$,
  $$values (1::bigint)$$,
  'Pedido de exclusão registrado no fluxo existente'
);
select results_eq(
  $$select action, reason, changed_fields from private.platform_admin_audit_events
    where target_user_id = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'
    order by occurred_at, action$$,
  $$values
    ('account_suspended'::text, 'Pagamento em atraso'::text, array['account_status']::text[]),
    ('account_reactivated', 'Pagamento regularizado', array['account_status']),
    ('profile_updated', 'Pedido do usuário', array['full_name', 'phone']),
    ('password_set', 'Usuário perdeu o acesso', array[]::text[]),
    ('deletion_scheduled', 'Pedido de encerramento', array['account_status'])$$,
  'Cada ação deixa ator, alvo, ação e motivo'
);
select throws_ok(
  $$update private.platform_admin_audit_events set reason = 'apagado'$$,
  '42501',
  'platform admin audit events are immutable',
  'A trilha de auditoria não muda'
);

update public.profiles set account_status = 'active'
  where id = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
select public.grant_platform_admin('platform-user@example.test');
select set_config('request.jwt.claim.sub', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', true);
set local role authenticated;
select throws_ok(
  $$select public.admin_record_event(
    'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'password_set', 'Assumir outro administrador'
  )$$,
  '42501',
  'cannot change access of another platform admin',
  'Administrador não troca a senha de outro administrador'
);
reset role;

select * from finish();
rollback;
