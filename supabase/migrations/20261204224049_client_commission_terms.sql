-- Comissão "% sobre o que passar de um limite mensal" é combinada uma vez com o cliente, mas a
-- calculadora da cobrança avulsa pedia limite e percentual todo mês. Guardar os termos no
-- cliente deixa a calculadora pré-preenchida; o valor da comissão continua calculado e
-- confirmado na cobrança, nunca lançado automaticamente.
alter table public.clients
  add column commission_threshold numeric(15,2),
  add column commission_rate numeric(5,2),
  add constraint clients_commission_terms_check check (
    (commission_threshold is null and commission_rate is null)
    or (
      commission_threshold >= 0
      and commission_rate > 0
      and commission_rate <= 100
    )
  );

comment on column public.clients.commission_threshold is
  'Limite mensal a partir do qual há comissão. Pré-preenche a calculadora da cobrança.';
comment on column public.clients.commission_rate is
  'Percentual da comissão sobre o excedente (2,5 = 2,5%). Pré-preenche a calculadora.';

grant insert (commission_threshold, commission_rate) on table public.clients to authenticated;
grant update (commission_threshold, commission_rate) on table public.clients to authenticated;
