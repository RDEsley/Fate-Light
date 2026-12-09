-- Mensagem de cobrança manual (ADR-0037): rodapé opcional, em itálico no fim do texto, e a
-- imagem que acompanha a mensagem. A imagem pode ser a padrão do sistema, uma enviada pelo
-- usuário ou nenhuma. A enviada fica em bucket privado e é exibida por URL assinada de curta
-- duração, nunca persistida.

alter table public.whatsapp_reminder_settings
  add column message_footer text,
  add column message_image text not null default 'default',
  add constraint whatsapp_settings_message_footer_check
    check (message_footer is null or char_length(btrim(message_footer)) between 2 and 80),
  add constraint whatsapp_settings_message_image_check
    check (message_image in ('default', 'custom', 'none'));

comment on column public.whatsapp_reminder_settings.message_image is
  'Imagem da cobrança manual: default (do sistema), custom (enviada, em message-images) ou none.';

grant insert (message_footer, message_image), update (message_footer, message_image)
  on table public.whatsapp_reminder_settings to authenticated;

-- Um objeto por workspace em `{workspace_id}/whatsapp-header`, substituído a cada envio.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'message-images',
  'message-images',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy message_images_select_owner
on storage.objects for select to authenticated
using (
  bucket_id = 'message-images'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and name = (storage.foldername(name))[1] || '/whatsapp-header'
  and (select private.is_active_workspace_owner(((storage.foldername(name))[1])::uuid))
);

create policy message_images_insert_owner
on storage.objects for insert to authenticated
with check (
  bucket_id = 'message-images'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and name = (storage.foldername(name))[1] || '/whatsapp-header'
  and (select private.is_active_workspace_owner(((storage.foldername(name))[1])::uuid))
  and owner_id = (select auth.uid()::text)
);

-- A troca de imagem usa upsert, que passa pelo update do objeto existente.
create policy message_images_update_owner
on storage.objects for update to authenticated
using (
  bucket_id = 'message-images'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and (select private.is_active_workspace_owner(((storage.foldername(name))[1])::uuid))
)
with check (
  bucket_id = 'message-images'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and name = (storage.foldername(name))[1] || '/whatsapp-header'
  and (select private.is_active_workspace_owner(((storage.foldername(name))[1])::uuid))
  and owner_id = (select auth.uid()::text)
);

create policy message_images_delete_owner
on storage.objects for delete to authenticated
using (
  bucket_id = 'message-images'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and (select private.is_active_workspace_owner(((storage.foldername(name))[1])::uuid))
);
