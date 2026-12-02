-- A retenção de 30 dias do assistente (ADR-0026) dependia de alguém usar o assistente: a limpeza
-- só rodava ao consumir cota. Sem uso, perguntas antigas ficavam guardadas além do prometido.
-- O agendador diário passa a chamar esta função com a chave secreta.

create function public.purge_expired_agent_data()
returns void
language sql
security definer
set search_path = ''
as $$
  select private.purge_agent_data();
$$;

revoke all on function public.purge_expired_agent_data() from public, anon, authenticated;
grant execute on function public.purge_expired_agent_data() to service_role;

comment on function public.purge_expired_agent_data() is
  'Remove execuções do assistente com mais de 30 dias; chamada pelo agendador diário.';
