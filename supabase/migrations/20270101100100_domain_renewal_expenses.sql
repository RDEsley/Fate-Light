-- Despesa de renovação ligada ao domínio. O par domínio + vencimento identifica a renovação, e o
-- índice único impede duas despesas para a mesma: criar pelo alerta e de novo pela lista de
-- domínios leva à que já existe.

alter table public.expenses
  add column domain_id uuid,
  add column domain_renewal_on date,
  add constraint expenses_domain_fk
    foreign key (workspace_id, domain_id)
    references public.domains (workspace_id, id)
    on delete set null (domain_id),
  add constraint expenses_domain_renewal_check
    check (domain_id is null or domain_renewal_on is not null);

create unique index expenses_domain_renewal_unique
  on public.expenses (workspace_id, domain_id, domain_renewal_on)
  where domain_id is not null;

grant insert (domain_id, domain_renewal_on) on table public.expenses to authenticated;
grant update (domain_id, domain_renewal_on) on table public.expenses to authenticated;

comment on column public.expenses.domain_id is
  'Domínio cuja renovação esta despesa paga; nulo nas demais.';
comment on column public.expenses.domain_renewal_on is
  'Vencimento do domínio que a despesa renova. Pagar não muda a data do domínio.';
