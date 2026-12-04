-- Observações do cliente acendem a marca de atenção no card, então serviam mal para guardar o
-- histórico da relação: quem anotava acordos, combinados e contexto ali via o cliente sempre
-- "em alerta". `details` recebe essa descrição longa e neutra; `notes` volta a ser só o que
-- pede atenção.
alter table public.clients
  add column details text,
  add constraint clients_details_length_check
    check (details is null or char_length(details) <= 10000);

comment on column public.clients.details is
  'Descrição do cliente, acordos e contexto da relação. Não sinaliza atenção, ao contrário de notes.';

-- A tabela usa grants por coluna: sem eles a coluna nova não seria gravável pelo app.
grant insert (details) on table public.clients to authenticated;
grant update (details) on table public.clients to authenticated;
