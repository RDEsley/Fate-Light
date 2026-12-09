begin;

select plan(8);

insert into auth.users (id, email)
values
  ('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5', 'image-a@example.test'),
  ('f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6', 'image-b@example.test');

select set_config('request.jwt.claim.role', 'authenticated', true);

select set_config('request.jwt.claim.sub', 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5', true);
set local role authenticated;
select * from public.bootstrap_identity_workspace(
  'Imagem A', 'Imagem A',
  (select array_agg(id order by document_type) from public.legal_documents where status = 'published' and is_required)
);
reset role;

select set_config('request.jwt.claim.sub', 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6', true);
set local role authenticated;
select * from public.bootstrap_identity_workspace(
  'Imagem B', 'Imagem B',
  (select array_agg(id order by document_type) from public.legal_documents where status = 'published' and is_required)
);
reset role;

create temporary table image_workspaces as
select user_id, workspace_id from public.workspace_members
where user_id in ('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5', 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6');
grant select on image_workspaces to authenticated;

select results_eq(
  $$select public from storage.buckets where id = 'message-images'$$,
  array[false],
  'O bucket das imagens da mensagem é privado'
);

select set_config('request.jwt.claim.sub', 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5', true);
set local role authenticated;

select lives_ok(
  $$insert into storage.objects (bucket_id, name, owner_id)
    select 'message-images', workspace_id || '/whatsapp-header', auth.uid()::text
    from image_workspaces where user_id = auth.uid()$$,
  'O dono envia a imagem do próprio workspace'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner_id)
    select 'message-images', workspace_id || '/outra.png', auth.uid()::text
    from image_workspaces where user_id = auth.uid()$$,
  '42501',
  null,
  'Só existe um caminho de imagem por workspace'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner_id)
    select 'message-images', workspace_id || '/whatsapp-header', auth.uid()::text
    from image_workspaces where user_id <> auth.uid()$$,
  '42501',
  null,
  'O dono não grava imagem em outro workspace'
);

select lives_ok(
  $$insert into public.whatsapp_reminder_settings (workspace_id, message_footer, message_image)
    select workspace_id, 'Mensagem automática.', 'custom'
    from image_workspaces where user_id = auth.uid()$$,
  'O dono salva rodapé e escolha de imagem'
);

select throws_ok(
  $$update public.whatsapp_reminder_settings set message_image = 'gif'$$,
  '23514',
  null,
  'Escolha de imagem fora da lista é recusada'
);

select throws_ok(
  $$update public.whatsapp_reminder_settings set message_footer = ' x '$$,
  '23514',
  null,
  'Rodapé precisa de pelo menos 2 caracteres'
);
reset role;

-- O outro workspace não enxerga a imagem do primeiro.
select set_config('request.jwt.claim.sub', 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6', true);
set local role authenticated;
select is(
  (select count(*)::integer from storage.objects where bucket_id = 'message-images'),
  0,
  'Outro workspace não lê a imagem alheia'
);
reset role;

select * from finish();
rollback;
