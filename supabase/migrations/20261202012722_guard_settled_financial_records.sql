-- ADR-0028: o que já foi liquidado não é reescrito, nem pela API.
--
-- Os grants de coluna deixam o dono atualizar valor, data e situação de cobranças e despesas, e
-- a trava "paga não muda" existia só nas Server Actions. Pelo PostgREST, o próprio dono podia
-- reescrever uma cobrança paga ou quitar sem passar pela função que agenda o próximo ciclo.
--
-- A trava vale para a escrita direta (papéis authenticated/anon). As funções security definer
-- do sistema rodam como dono das tabelas e continuam responsáveis pelas próprias regras:
-- quitação, cancelamento, transferência, consolidação e exclusão corretiva.

create function private.guard_charge_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Pagamento no futuro não existe, venha de onde vier (cadastro "já paga", importação).
  if new.status = 'paid'
    and new.paid_at is not null
    and (tg_op = 'INSERT' or new.paid_at is distinct from old.paid_at)
    and (new.paid_at at time zone 'UTC')::date > current_date + 1 then
    raise check_violation using message = 'payment date cannot be in the future';
  end if;

  if tg_op = 'INSERT' or current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if old.status = 'pending' then
    if new.status = 'paid' then
      raise insufficient_privilege
        using message = 'pending charges are settled by settle_charge_and_schedule_next';
    end if;
    return new;
  end if;

  -- Receita anterior ao sistema (ADR-0017): valor, data e data de pagamento seguem editáveis.
  if old.status = 'paid'
    and new.status = 'paid'
    and old.payment_method = 'Histórico'
    and old.client_service_id is null
    and new.client_service_id is null
    and new.payment_method is not distinct from old.payment_method
    and new.media_budget = old.media_budget
    and new.additional_fee = old.additional_fee
    and new.additional_fee_is_revenue = old.additional_fee_is_revenue then
    return new;
  end if;

  if new.status is distinct from old.status
    or new.paid_at is distinct from old.paid_at
    or new.payment_method is distinct from old.payment_method
    or new.company_revenue is distinct from old.company_revenue
    or new.media_budget is distinct from old.media_budget
    or new.additional_fee is distinct from old.additional_fee
    or new.additional_fee_is_revenue is distinct from old.additional_fee_is_revenue
    or new.due_date is distinct from old.due_date
    or new.client_service_id is distinct from old.client_service_id
    or new.cancel_reason_code is distinct from old.cancel_reason_code
    or new.cancel_reason is distinct from old.cancel_reason
    or new.cancelled_at is distinct from old.cancelled_at then
    raise insufficient_privilege using message = 'settled charge cannot be rewritten';
  end if;

  return new;
end;
$$;

create function private.guard_expense_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.status = 'paid'
    and new.paid_at is not null
    and (tg_op = 'INSERT' or new.paid_at is distinct from old.paid_at)
    and (new.paid_at at time zone 'UTC')::date > current_date + 1 then
    raise check_violation using message = 'payment date cannot be in the future';
  end if;

  if tg_op = 'INSERT' or current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if old.status = 'pending' then
    if new.status = 'paid' then
      raise insufficient_privilege
        using message = 'pending expenses are settled by settle_expense_and_schedule_next';
    end if;
    return new;
  end if;

  if new.status is distinct from old.status
    or new.paid_at is distinct from old.paid_at
    or new.amount is distinct from old.amount
    or new.due_date is distinct from old.due_date
    or new.expense_type is distinct from old.expense_type then
    raise insufficient_privilege using message = 'settled expense cannot be rewritten';
  end if;

  return new;
end;
$$;

revoke all on function private.guard_charge_write() from public, anon, authenticated, service_role;
revoke all on function private.guard_expense_write() from public, anon, authenticated, service_role;

create trigger charges_guard_settled_write
before insert or update on public.charges
for each row execute function private.guard_charge_write();

create trigger expenses_guard_settled_write
before insert or update on public.expenses
for each row execute function private.guard_expense_write();
