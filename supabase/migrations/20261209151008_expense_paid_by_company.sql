-- ADR-0036: despesa pessoal paga com o dinheiro da empresa. Não entra em despesas pagas nem no
-- resultado gerencial; o painel a mostra à parte, como retirada pessoal, e desconta da sobra.
-- Compatível com o app já publicado: coluna com padrão e nenhuma assinatura de função muda.

alter table public.expenses
  add column paid_by_company boolean not null default false;

alter table public.expenses
  add constraint expenses_paid_by_company_check
    check (not paid_by_company or expense_scope = 'personal');

comment on column public.expenses.paid_by_company is
  'Despesa pessoal paga pela conta da empresa: aparece no painel como retirada (ADR-0036).';

grant insert (paid_by_company) on table public.expenses to authenticated;
grant update (paid_by_company) on table public.expenses to authenticated;

-- A ocorrência seguinte de uma série herda também a marca de quem paga.
create or replace function private.inherit_expense_series_traits()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_previous public.expenses%rowtype;
begin
  select expense.*
  into v_previous
  from public.expenses as expense
  where expense.workspace_id = new.workspace_id
    and expense.recurrence_group_id = new.recurrence_group_id
    and expense.recurrence_sequence < new.recurrence_sequence
  order by expense.recurrence_sequence desc
  limit 1;

  if v_previous.id is not null then
    new.expense_scope := v_previous.expense_scope;
    new.reimbursed_by := v_previous.reimbursed_by;
    new.auto_pay := v_previous.auto_pay;
    new.paid_by_company := v_previous.paid_by_company;
  end if;

  return new;
end;
$$;

revoke all on function private.inherit_expense_series_traits()
  from public, anon, authenticated, service_role;
