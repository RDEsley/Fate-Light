-- Domínio sem cliente: o site da própria empresa, um domínio reservado para um projeto futuro
-- ou um domínio pessoal também vencem e precisam de alerta. Até aqui o cadastro exigia um
-- cliente e a saída era inventar um "cliente" com o nome da própria empresa.
--
-- As chaves estrangeiras compostas (workspace_id, client_id) e
-- (workspace_id, client_id, client_entity_id) usam MATCH SIMPLE: com client_id nulo elas não
-- são verificadas. A empresa/marca, porém, só faz sentido dentro de um cliente, então a regra
-- vira uma check explícita.

alter table public.domains
  alter column client_id drop not null;

alter table public.domains
  add constraint domains_entity_requires_client_check
  check (client_entity_id is null or client_id is not null);

comment on column public.domains.client_id is
  'Cliente dono do domínio; nulo quando o domínio é da própria empresa ou ainda não tem cliente.';
