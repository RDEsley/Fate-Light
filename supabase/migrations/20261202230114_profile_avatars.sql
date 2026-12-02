-- Foto de perfil (ADR-0003): bucket privado, um único objeto por usuário em
-- `{user_id}/avatar`. Só o próprio usuário lê, envia, substitui ou remove a sua foto;
-- a exibição usa URL assinada de curta duração, nunca persistida.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-avatars',
  'profile-avatars',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy profile_avatars_select_own
on storage.objects for select to authenticated
using (
  bucket_id = 'profile-avatars'
  and name = (select auth.uid()::text) || '/avatar'
);

create policy profile_avatars_insert_own
on storage.objects for insert to authenticated
with check (
  bucket_id = 'profile-avatars'
  and name = (select auth.uid()::text) || '/avatar'
  and owner_id = (select auth.uid()::text)
);

-- A troca de foto usa upsert, que passa pelo update do objeto existente.
create policy profile_avatars_update_own
on storage.objects for update to authenticated
using (
  bucket_id = 'profile-avatars'
  and name = (select auth.uid()::text) || '/avatar'
)
with check (
  bucket_id = 'profile-avatars'
  and name = (select auth.uid()::text) || '/avatar'
  and owner_id = (select auth.uid()::text)
);

create policy profile_avatars_delete_own
on storage.objects for delete to authenticated
using (
  bucket_id = 'profile-avatars'
  and name = (select auth.uid()::text) || '/avatar'
);
