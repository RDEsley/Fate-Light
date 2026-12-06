-- ADR-0031: corrigir a data do pagamento de uma cobrança paga.
--
-- A ADR-0028 tornou a cobrança paga imutável pela API. Um dia errado na baixa obrigava a excluir
-- a cobrança paga (ADR-0019) e lançá-la de novo, perdendo comprovante, nota e o vínculo com o
-- ciclo do serviço. Esta função muda só `paid_at`: valores, forma de pagamento, vencimento e
-- agenda continuam como estão.

create function public.correct_charge_payment_date(
  p_charge_id uuid,
  p_paid_on date
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_charge public.charges%rowtype;
  v_paid_at timestamptz;
begin
  -- Autoriza antes de travar a linha (mesma ordem das demais RPCs financeiras).
  select charge.*
  into v_charge
  from public.charges as charge
  where charge.id = p_charge_id
    and charge.status = 'paid'
    and (select private.is_active_workspace_owner(charge.workspace_id))
  for update;

  if v_charge.id is null
    or (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_charge.workspace_id)) then
    raise insufficient_privilege using message = 'paid workspace charge required';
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
  if v_paid_at = v_charge.paid_at then
    return;
  end if;

  update public.charges
  set paid_at = v_paid_at
  where id = v_charge.id;

  -- O valor adicional recebido junto (ADR-0030) entrou no mesmo dia: acompanha a correção.
  -- Só o que ainda está na data antiga, para não desfazer um ajuste feito nele à parte.
  update public.charges
  set
    paid_at = v_paid_at,
    due_date = p_paid_on
  where source_charge_id = v_charge.id
    and workspace_id = v_charge.workspace_id
    and status = 'paid'
    and paid_at = v_charge.paid_at;
end;
$fn$;

revoke all on function public.correct_charge_payment_date(uuid, date)
  from public, anon, authenticated;
grant execute on function public.correct_charge_payment_date(uuid, date)
  to authenticated;

comment on function public.correct_charge_payment_date(uuid, date) is
  'Corrige a data do pagamento de uma cobrança paga do workspace do dono (ADR-0031).';
