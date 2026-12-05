-- Busca de clientes e empresas/marcas sem diferenciar acentos: "sergio" precisa achar
-- "Sérgio". O PostgREST não aplica função sobre a coluna no filtro, então cada tabela ganha
-- uma coluna gerada com o texto já sem acento e em minúsculas; a aplicação tira os acentos
-- do termo digitado e compara com `ilike` nessa coluna.

create extension if not exists unaccent with schema extensions;

-- `unaccent` é STABLE (o dicionário pode mudar) e coluna gerada só aceita expressão IMMUTABLE.
-- Fixar o dicionário pelo nome qualificado torna o resultado estável na prática; é o desenho
-- recomendado pela própria documentação do Postgres para índices e colunas geradas.
create function private.unaccent_text(p_value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p_value, '')))
$$;

comment on function private.unaccent_text(text) is
  'Texto em minúsculas e sem acentos, para as colunas search_text de busca.';

-- Quem grava cliente ou empresa calcula a coluna gerada com os próprios privilégios: precisa
-- executar a função e enxergar o schema da extensão (o Supabase já concede o uso do schema;
-- a linha deixa a dependência explícita).
grant usage on schema extensions to authenticated, service_role;
revoke all on function private.unaccent_text(text) from public;
grant execute on function private.unaccent_text(text) to authenticated, service_role;

alter table public.clients
  add column search_text text
  generated always as (
    private.unaccent_text(
      coalesce(name, '') || ' ' || coalesce(trade_name, '') || ' ' || coalesce(responsible_name, '')
    )
  ) stored;

comment on column public.clients.search_text is
  'Nome, nome fantasia e responsável sem acentos e em minúsculas, para a busca.';

alter table public.client_entities
  add column search_text text
  generated always as (
    private.unaccent_text(coalesce(display_name, '') || ' ' || coalesce(legal_name, ''))
  ) stored;

comment on column public.client_entities.search_text is
  'Nome e razão social da empresa/marca sem acentos e em minúsculas, para a busca.';
