begin;

select plan(6);

insert into auth.users (id, email)
values
  ('97979797-9797-4797-8797-979797979797', 'avatar-owner@example.test'),
  ('98989898-9898-4898-8898-989898989898', 'avatar-other@example.test');

select results_eq(
  $$select public from storage.buckets where id = 'profile-avatars'$$,
  array[false],
  'O bucket de fotos de perfil é privado'
);

select set_config('request.jwt.claim.sub', '97979797-9797-4797-8797-979797979797', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$insert into storage.objects (bucket_id, name, owner_id)
    values ('profile-avatars', '97979797-9797-4797-8797-979797979797/avatar',
      '97979797-9797-4797-8797-979797979797')$$,
  'O usuário envia a própria foto'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner_id)
    values ('profile-avatars', '98989898-9898-4898-8898-989898989898/avatar',
      '97979797-9797-4797-8797-979797979797')$$,
  '42501',
  null,
  'O usuário não grava a foto de outra pessoa'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner_id)
    values ('profile-avatars', '97979797-9797-4797-8797-979797979797/outro.png',
      '97979797-9797-4797-8797-979797979797')$$,
  '42501',
  null,
  'Só o caminho fixo da foto é aceito'
);

select results_eq(
  $$select count(*) from storage.objects where bucket_id = 'profile-avatars'$$,
  array[1::bigint],
  'O dono enxerga a própria foto'
);

select set_config('request.jwt.claim.sub', '98989898-9898-4898-8898-989898989898', true);

select results_eq(
  $$select count(*) from storage.objects where bucket_id = 'profile-avatars'$$,
  array[0::bigint],
  'Outro usuário não enxerga a foto alheia'
);

select * from finish();
rollback;
