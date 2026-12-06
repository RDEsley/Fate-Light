-- ADR-0031: corrigir a data do pagamento de uma despesa paga, como já acontece na cobrança.
--
-- A ADR-0028 tornou a despesa paga imutável pela API. Um dia errado na baixa obrigava a excluir a
-- despesa paga e lançá-la de novo, perdendo comprovante e o vínculo com a série mensal. Esta
-- função muda só `paid_at`: valor, vencimento, forma de pagamento e recorrência ficam como estão.

create function public.correct_expense_payment_date(
  p_expense_id uuid,
  p_paid_on date
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_expense public.expenses%rowtype;
  v_paid_at timestamptz;
begin
  -- Autoriza antes de travar a linha (mesma ordem das demais RPCs financeiras).
  select expense.*
  into v_expense
  from public.expenses as expense
  where expense.id = p_expense_id
    and expense.status = 'paid'
    and (select private.is_active_workspace_owner(expense.workspace_id))
  for update;

  if v_expense.id is null
    or (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_expense.workspace_id)) then
    raise insufficient_privilege using message = 'paid workspace expense required';
  end if;

  if p_paid_on is null then
    raise check_violation using message = 'payment date is required';
  end if;

  -- Mesma regra da baixa: o pagamento pode ter sido registrado com atraso, nunca no futuro.
  if p_paid_on > current_date + 1 then
    raise check_violation using message = 'payment date cannot be in the future';
  end if;

  -- Meio-dia UTC, como na baixa: o dia civil não muda em nenhum fuso do Brasil.
  v_paid_at := (p_paid_on + time '12:00') at time zone 'UTC';
  if v_paid_at = v_expense.paid_at then
    return;
  end if;

  update public.expenses
  set paid_at = v_paid_at
  where id = v_expense.id
    and workspace_id = v_expense.workspace_id;
end;
$fn$;

revoke all on function public.correct_expense_payment_date(uuid, date)
  from public, anon, authenticated;
grant execute on function public.correct_expense_payment_date(uuid, date)
  to authenticated;

comment on function public.correct_expense_payment_date(uuid, date) is
  'Corrige a data do pagamento de uma despesa paga do workspace do dono (ADR-0031).';
