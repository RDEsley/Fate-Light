-- "Último acesso" do console mostrava o último login: `profiles.last_seen_at` existe desde o
-- começo, mas nada o gravava. Uma sessão que continua aberta por semanas não faz login de novo,
-- e a conta em uso diário parecia abandonada.
--
-- Rollback:
--   drop function public.touch_last_seen();
--   drop function private.touch_last_seen();

-- A coluna segue sem grant de update: a pessoa não escolhe a data, só marca "agora".
create or replace function private.touch_last_seen()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.profiles
  set last_seen_at = statement_timestamp()
  where id = (select auth.uid())
    and account_status = 'active'
    -- No máximo uma gravação por hora: basta para "último acesso" e não pesa a cada página.
    and (last_seen_at is null or last_seen_at < statement_timestamp() - interval '1 hour');
$$;

revoke all on function private.touch_last_seen() from public, anon, authenticated, service_role;
grant execute on function private.touch_last_seen() to authenticated;

create or replace function public.touch_last_seen()
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.touch_last_seen();
$$;

revoke all on function public.touch_last_seen() from public, anon, authenticated, service_role;
grant execute on function public.touch_last_seen() to authenticated;

comment on function public.touch_last_seen() is
  'Marca o último acesso da própria conta, no máximo uma vez por hora.';
