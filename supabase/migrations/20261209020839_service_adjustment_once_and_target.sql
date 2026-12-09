-- Lembrete de reajuste: além de "a cada N meses", pode ser um aviso único ("daqui a N meses"),
-- e a referência pode ser um novo valor mensal em vez de um percentual. O novo valor é só
-- informativo: o preço do serviço continua o mesmo até o usuário editá-lo.

alter table public.client_services
  add column adjustment_repeats boolean not null default true,
  add column adjustment_target_price numeric(14, 2),
  add constraint client_services_adjustment_target_check
    check (adjustment_target_price is null or adjustment_target_price > 0);

-- O percentual deixa de ser obrigatório: quem informa o novo valor não precisa calculá-lo.
-- O valor pretendido fica fora da regra de "tudo nulo": as RPCs que desligam o lembrete não o
-- conhecem, e o app o limpa logo em seguida.
alter table public.client_services drop constraint client_services_adjustment_check;
alter table public.client_services add constraint client_services_adjustment_check check (
  (
    adjustment_interval_months is null
    and adjustment_rate is null
    and next_adjustment_date is null
  )
  or (
    adjustment_interval_months between 1 and 60
    and (adjustment_rate is null or adjustment_rate between 0 and 100)
    and next_adjustment_date is not null
  )
);

comment on column public.client_services.adjustment_repeats is
  'true: o lembrete de reajuste volta a cada intervalo; false: avisa uma vez e se encerra.';
comment on column public.client_services.adjustment_target_price is
  'Novo valor mensal pretendido no reajuste. Informativo: não altera o preço do serviço.';

-- O app grava o modo e o valor depois das RPCs de aplicar/editar o serviço, e registra o
-- reajuste feito (avança a data ou encerra o aviso único) com um update direto.
grant update (
  adjustment_repeats, adjustment_target_price, adjustment_interval_months, adjustment_rate,
  next_adjustment_date
) on table public.client_services to authenticated;
