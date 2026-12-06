-- ADR-0033: parcelas de venda única tratadas em conjunto — excluir as pendentes de uma vez e
-- recriar as de um serviço que ficou sem cobrança nenhuma.
--
-- Quando o negócio parcelado é desfeito, excluir dez parcelas uma a uma era o único caminho.
-- Esta função remove, a partir de uma parcela pendente, todas as pendentes do mesmo serviço de
-- venda única. O que já foi pago ou cancelado continua como histórico. Se nada restar, o serviço
-- também sai: sem cobrança nenhuma, ele não representa mais nada na ficha do cliente.

create function public.delete_pending_installments(p_charge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_charge public.charges%rowtype;
  v_service public.client_services%rowtype;
  v_deleted integer;
  v_service_removed boolean := false;
begin
  -- Autoriza antes de travar a linha (ADR-0028).
  select charge.*
  into v_charge
  from public.charges as charge
  where charge.id = p_charge_id
    and (select private.is_active_workspace_owner(charge.workspace_id))
  for update;

  if v_charge.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_charge.workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if v_charge.status <> 'pending' or v_charge.client_service_id is null then
    return jsonb_build_object('status', 'blocked');
  end if;

  select service.*
  into v_service
  from public.client_services as service
  where service.id = v_charge.client_service_id
    and service.workspace_id = v_charge.workspace_id
  for update;

  -- Só venda única parcelada: no recorrente, as pendentes são ciclos da agenda.
  if v_service.id is null
    or v_service.billing_type <> 'single'
    or v_service.installment_count < 2 then
    return jsonb_build_object('status', 'blocked');
  end if;

  if exists (
    select 1
    from public.fiscal_documents as document
    join public.charges as charge
      on charge.workspace_id = document.workspace_id
      and charge.id = document.charge_id
    where charge.workspace_id = v_service.workspace_id
      and charge.client_service_id = v_service.id
      and charge.status = 'pending'
  ) then
    return jsonb_build_object('status', 'documents_attached');
  end if;

  delete from public.charges
  where workspace_id = v_service.workspace_id
    and client_service_id = v_service.id
    and status = 'pending';
  get diagnostics v_deleted = row_count;

  if not exists (
    select 1
    from public.charges as charge
    where charge.workspace_id = v_service.workspace_id
      and charge.client_service_id = v_service.id
  ) then
    delete from public.client_services
    where workspace_id = v_service.workspace_id
      and id = v_service.id;
    v_service_removed := true;
  end if;

  return jsonb_build_object(
    'status', 'deleted',
    'deleted', v_deleted,
    'service_removed', v_service_removed
  );
end;
$fn$;

revoke all on function public.delete_pending_installments(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_pending_installments(uuid)
  to authenticated;

comment on function public.delete_pending_installments(uuid) is
  'Exclui todas as parcelas pendentes da venda parcelada da cobrança informada; remove o serviço '
  'quando nada mais resta dele (ADR-0033).';

-- O caminho inverso: venda única ativa que ficou sem cobrança nenhuma (parcelas excluídas uma a
-- uma, por exemplo) seguia "Ativa" na ficha sem aparecer em Cobranças nem em Alertas, e não havia
-- como cobrá-la de novo. Esta função recria as parcelas a partir do próximo vencimento do serviço,
-- com o mesmo rateio de apply_service_to_client. Só age quando não existe pendente nem paga.
create function public.restore_single_service_charges(p_service_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_service public.client_services%rowtype;
  v_first_due date;
  v_index integer;
  v_count integer;
  v_charge_revenue numeric(15, 2);
  v_charge_media numeric(15, 2);
  v_charge_additional numeric(15, 2);
begin
  select service.*
  into v_service
  from public.client_services as service
  where service.id = p_service_id
    and (select private.is_active_workspace_owner(service.workspace_id))
  for update;

  if v_service.id is null then
    return 'not_found';
  end if;

  if (select auth.uid()) is null
    or not (select private.is_active_workspace_owner(v_service.workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  if v_service.billing_type <> 'single'
    or v_service.status <> 'active'
    or exists (
      select 1
      from public.charges as charge
      where charge.client_service_id = v_service.id
        and charge.workspace_id = v_service.workspace_id
        and charge.status in ('pending', 'paid')
    ) then
    return 'blocked';
  end if;

  v_count := greatest(v_service.installment_count, 1);
  v_first_due := coalesce(
    v_service.next_due_date,
    (select (statement_timestamp() at time zone workspace.timezone)::date
      from public.workspaces as workspace where workspace.id = v_service.workspace_id),
    current_date
  );

  for v_index in 1..v_count loop
    v_charge_revenue := (
      floor(v_service.company_revenue * 100 / v_count)
      + case when v_index <= mod(round(v_service.company_revenue * 100)::bigint, v_count)
        then 1 else 0 end
    ) / 100;
    v_charge_media := (
      floor(v_service.media_budget * 100 / v_count)
      + case when v_index <= mod(round(v_service.media_budget * 100)::bigint, v_count)
        then 1 else 0 end
    ) / 100;
    v_charge_additional := (
      floor(v_service.additional_fee * 100 / v_count)
      + case when v_index <= mod(round(v_service.additional_fee * 100)::bigint, v_count)
        then 1 else 0 end
    ) / 100;

    insert into public.charges (
      workspace_id, client_id, client_entity_id, client_service_id, description, due_date,
      company_revenue, media_budget, additional_fee, additional_fee_is_revenue, status
    ) values (
      v_service.workspace_id, v_service.client_id, v_service.client_entity_id, v_service.id,
      v_service.name || case when v_count > 1
        then ' · parcela ' || v_index || '/' || v_count else '' end,
      private.add_months_clamped(v_first_due, v_index - 1),
      v_charge_revenue, v_charge_media, v_charge_additional,
      v_service.additional_fee_is_revenue, 'pending'
    );
  end loop;

  return 'restored';
end;
$fn$;

revoke all on function public.restore_single_service_charges(uuid)
  from public, anon, authenticated;
grant execute on function public.restore_single_service_charges(uuid)
  to authenticated;

comment on function public.restore_single_service_charges(uuid) is
  'Recria as parcelas de uma venda única ativa que ficou sem cobrança pendente ou paga (ADR-0033).';
