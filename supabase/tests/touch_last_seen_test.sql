begin;

select plan(6);

insert into auth.users (id, email)
values
  ('95959595-9595-4595-8595-959595959591', 'last-seen@example.test'),
  ('95959595-9595-4595-8595-959595959592', 'last-seen-other@example.test');

insert into public.profiles (id, full_name)
values
  ('95959595-9595-4595-8595-959595959591', 'Conta Que Acessa'),
  ('95959595-9595-4595-8595-959595959592', 'Outra Conta');

select set_config('request.jwt.claim.sub', '95959595-9595-4595-8595-959595959591', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok('select public.touch_last_seen()', 'A conta marca o próprio acesso');
select throws_ok(
  $$update public.profiles set last_seen_at = now() where id = '95959595-9595-4595-8595-959595959591'$$,
  '42501',
  null,
  'A data não é gravável direto'
);

reset role;
select isnt(
  (select last_seen_at from public.profiles where id = '95959595-9595-4595-8595-959595959591'),
  null,
  'O acesso ficou gravado'
);
select is(
  (select last_seen_at from public.profiles where id = '95959595-9595-4595-8595-959595959592'),
  null,
  'Outra conta não é tocada'
);

update public.profiles
set last_seen_at = statement_timestamp() - interval '10 minutes'
where id = '95959595-9595-4595-8595-959595959591';
set local role authenticated;
select public.touch_last_seen();
reset role;
select ok(
  (select last_seen_at < statement_timestamp() - interval '9 minutes'
   from public.profiles where id = '95959595-9595-4595-8595-959595959591'),
  'Dentro da mesma hora não grava de novo'
);

set local role anon;
select throws_ok('select public.touch_last_seen()', '42501', null, 'Sessão ausente não executa');
reset role;

select * from finish();

rollback;
