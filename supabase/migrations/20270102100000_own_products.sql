-- Produtos próprios (ADR-0043): o que a empresa criou e que gera receita para ela mesma. A empresa
-- é a dona da conta, não cliente dela, então a receita aponta para o produto no lugar do cliente.

create table public.own_products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  name text not null,
  kind text not null default 'system',
  url text,
  status text not null default 'active',
  started_on date,
  payment_day smallint,
  payer text,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid not null default auth.uid(),
  constraint own_products_workspace_id_id_unique unique (workspace_id, id),
  constraint own_products_name_check check (char_length(btrim(name)) between 2 and 120),
  constraint own_products_kind_check check (kind in ('system', 'app', 'course', 'other')),
  constraint own_products_url_check check (url is null or (char_length(url) <= 300 and url ~* '^https?://')),
  constraint own_products_status_check check (status in ('active', 'paused', 'ended')),
  constraint own_products_payment_day_check check (payment_day between 1 and 31),
  constraint own_products_payer_check
    check (payer is null or char_length(btrim(payer)) between 2 and 120),
  constraint own_products_notes_check check (notes is null or char_length(notes) <= 2000)
);

create index own_products_workspace_status_idx on public.own_products (workspace_id, status, name);

-- "Este mês não teve receita": silencia o lembrete daquele mês, sem lançar nada.
create table public.own_product_skips (
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  product_id uuid not null,
  month date not null,
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid(),
  primary key (workspace_id, product_id, month),
  constraint own_product_skips_product_fk
    foreign key (workspace_id, product_id)
    references public.own_products (workspace_id, id) on delete cascade,
  constraint own_product_skips_month_check check (extract(day from month) = 1)
);

alter table public.own_products enable row level security;
alter table public.own_products force row level security;
alter table public.own_product_skips enable row level security;
alter table public.own_product_skips force row level security;

revoke all on table public.own_products, public.own_product_skips from public, anon, authenticated;
grant select, delete on table public.own_products, public.own_product_skips to authenticated;
grant insert (workspace_id, name, kind, url, status, started_on, payment_day, payer, notes)
  on table public.own_products to authenticated;
grant update (name, kind, url, status, started_on, payment_day, payer, notes)
  on table public.own_products to authenticated;
grant insert (workspace_id, product_id, month) on table public.own_product_skips to authenticated;

create policy own_products_select_owner on public.own_products for select to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));
create policy own_products_insert_owner on public.own_products for insert to authenticated
with check (
  (select private.is_active_workspace_owner(workspace_id)) and created_by = (select auth.uid())
);
create policy own_products_update_owner on public.own_products for update to authenticated
using ((select private.is_active_workspace_owner(workspace_id)))
with check ((select private.is_active_workspace_owner(workspace_id)));
-- Produto com receita não é apagado: a FK das cobranças recusa, e a saída é encerrar.
create policy own_products_delete_owner on public.own_products for delete to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));

create policy own_product_skips_select_owner on public.own_product_skips for select to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));
create policy own_product_skips_insert_owner on public.own_product_skips for insert to authenticated
with check (
  (select private.is_active_workspace_owner(workspace_id)) and created_by = (select auth.uid())
);
create policy own_product_skips_delete_owner on public.own_product_skips for delete to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));

create trigger own_products_set_updated_at before update on public.own_products
for each row execute function private.set_updated_at();
create trigger own_products_set_updated_by before update on public.own_products
for each row execute function private.set_operational_updated_by();

-- Receita: a cobrança é de um cliente ou de um produto, nunca dos dois nem de nenhum. A do produto
-- só existe paga, com o valor que caiu; não há pendente com valor inventado.
alter table public.charges
  alter column client_id drop not null,
  add column product_id uuid,
  add column product_month date,
  add constraint charges_product_fk
    foreign key (workspace_id, product_id)
    references public.own_products (workspace_id, id) on delete restrict,
  add constraint charges_owner_check check ((client_id is null) <> (product_id is null)),
  add constraint charges_product_shape_check check (
    product_id is null
    or (
      status = 'paid'
      and client_entity_id is null
      and client_service_id is null
      and media_budget = 0
      and (additional_fee = 0 or additional_fee_is_revenue)
      and product_month is not null
      and extract(day from product_month) = 1
    )
  );

create index charges_product_idx on public.charges (workspace_id, product_id, product_month)
  where product_id is not null;

-- Custos do produto. Podem também ter cliente; os dois vínculos não se excluem.
alter table public.expenses
  add column product_id uuid,
  add constraint expenses_product_fk
    foreign key (workspace_id, product_id)
    references public.own_products (workspace_id, id) on delete set null (product_id);
alter table public.domains
  add column product_id uuid,
  add constraint domains_product_fk
    foreign key (workspace_id, product_id)
    references public.own_products (workspace_id, id) on delete set null (product_id);

create index expenses_product_idx on public.expenses (workspace_id, product_id)
  where product_id is not null;
create index domains_product_idx on public.domains (workspace_id, product_id)
  where product_id is not null;

grant insert (product_id), update (product_id) on table public.expenses to authenticated;
grant insert (product_id), update (product_id) on table public.domains to authenticated;

-- A próxima ocorrência de uma série herda o produto da última, qualquer que seja a rotina que a
-- cria (baixa manual ou débito automático).
create function private.inherit_expense_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.recurrence_group_id is not null and new.product_id is null
    and coalesce(new.recurrence_sequence, 1) > 1 then
    select expense.product_id
    into new.product_id
    from public.expenses as expense
    where expense.workspace_id = new.workspace_id
      and expense.recurrence_group_id = new.recurrence_group_id
    order by expense.recurrence_sequence desc nulls last
    limit 1;
  end if;
  return new;
end;
$$;

revoke all on function private.inherit_expense_product() from public, anon, authenticated;
create trigger expenses_inherit_product before insert on public.expenses
for each row execute function private.inherit_expense_product();

-- Recebimento de um produto: uma cobrança que já nasce paga.
create function public.register_product_revenue(
  p_product_id uuid,
  p_amount numeric,
  p_paid_on date,
  p_month date default null,
  p_payment_method text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.own_products%rowtype;
  v_month date := date_trunc('month', coalesce(p_month, p_paid_on))::date;
  v_id uuid;
begin
  select product.*
  into v_product
  from public.own_products as product
  where product.id = p_product_id
    and (select private.is_active_workspace_owner(product.workspace_id))
  for update;

  if v_product.id is null or (select auth.uid()) is null then
    raise insufficient_privilege using message = 'workspace product required';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise check_violation using message = 'revenue must be a positive value in cents';
  end if;
  if p_paid_on is null then
    raise check_violation using message = 'payment date is required';
  end if;

  insert into public.charges (
    workspace_id, product_id, product_month, description, due_date, company_revenue, media_budget,
    additional_fee, status, paid_at, payment_method, notes, created_by, updated_by
  ) values (
    v_product.workspace_id, v_product.id, v_month, 'Receita de ' || to_char(v_month, 'MM/YYYY'),
    p_paid_on, p_amount, 0, 0, 'paid',
    -- Meio-dia UTC, como na baixa: o dia civil não muda em nenhum fuso do Brasil.
    (p_paid_on + time '12:00') at time zone 'UTC', nullif(btrim(coalesce(p_payment_method, '')), ''),
    nullif(btrim(coalesce(p_notes, '')), ''), (select auth.uid()), (select auth.uid())
  )
  returning id into v_id;

  delete from public.own_product_skips
  where workspace_id = v_product.workspace_id
    and product_id = v_product.id
    and month = v_month;

  return v_id;
end;
$$;

revoke all on function public.register_product_revenue(uuid, numeric, date, date, text, text)
  from public, anon, authenticated;
grant execute on function public.register_product_revenue(uuid, numeric, date, date, text, text)
  to authenticated;

-- A empresa pode ter sido cadastrada como cliente antes de existirem produtos. Move só o que foi
-- escolhido: receitas pagas sem verba nem repasse, e despesas. Valores e datas não mudam.
create function public.move_client_records_to_product(
  p_client_id uuid,
  p_product_id uuid,
  p_charge_ids uuid[],
  p_expense_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
  v_charges integer;
  v_expenses integer;
  v_wanted_charges integer := coalesce(cardinality(p_charge_ids), 0);
  v_wanted_expenses integer := coalesce(cardinality(p_expense_ids), 0);
begin
  select product.workspace_id
  into v_workspace_id
  from public.own_products as product
  join public.clients as client
    on client.workspace_id = product.workspace_id and client.id = p_client_id
  where product.id = p_product_id
    and (select private.is_active_workspace_owner(product.workspace_id))
  for update of product, client;

  if v_workspace_id is null or (select auth.uid()) is null then
    raise insufficient_privilege using message = 'workspace product and client required';
  end if;

  update public.charges as charge
  set
    client_id = null,
    client_entity_id = null,
    client_service_id = null,
    product_id = p_product_id,
    product_month = date_trunc('month', coalesce(
      charge.due_date, (charge.paid_at at time zone 'UTC')::date
    ))::date
  where charge.workspace_id = v_workspace_id
    and charge.client_id = p_client_id
    and charge.id = any (p_charge_ids)
    and charge.status = 'paid'
    and charge.media_budget = 0
    and (charge.additional_fee = 0 or charge.additional_fee_is_revenue);
  get diagnostics v_charges = row_count;

  update public.expenses as expense
  set client_id = null, client_entity_id = null, product_id = p_product_id
  where expense.workspace_id = v_workspace_id
    and expense.client_id = p_client_id
    and expense.id = any (p_expense_ids);
  get diagnostics v_expenses = row_count;

  -- Tudo ou nada: se algo mudou desde a prévia, a pessoa confere de novo.
  if v_charges <> v_wanted_charges or v_expenses <> v_wanted_expenses then
    raise check_violation using message = 'selected records changed';
  end if;

  return jsonb_build_object('status', 'moved', 'charges', v_charges, 'expenses', v_expenses);
end;
$$;

revoke all on function public.move_client_records_to_product(uuid, uuid, uuid[], uuid[])
  from public, anon, authenticated;
grant execute on function public.move_client_records_to_product(uuid, uuid, uuid[], uuid[])
  to authenticated;

-- Histórico: o cadastro do produto é registrado como os demais.
alter table public.activity_events
  drop constraint activity_events_entity_type_check,
  add constraint activity_events_entity_type_check check (
    entity_type in ('client', 'client_service', 'charge', 'expense', 'domain', 'product')
  );

create or replace function private.capture_activity_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_new jsonb;
  v_old jsonb;
  v_workspace_id uuid;
  v_client_id uuid;
  v_entity_id uuid;
  v_entity_type text;
  v_action text;
  v_label text;
  v_summary text;
begin
  if (select auth.uid()) is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op <> 'DELETE' then
    v_new := to_jsonb(new);
  end if;
  if tg_op <> 'INSERT' then
    v_old := to_jsonb(old);
  end if;

  v_workspace_id := coalesce((v_new ->> 'workspace_id')::uuid, (v_old ->> 'workspace_id')::uuid);
  v_client_id := coalesce((v_new ->> 'client_id')::uuid, (v_old ->> 'client_id')::uuid);
  v_entity_id := coalesce((v_new ->> 'id')::uuid, (v_old ->> 'id')::uuid);
  v_entity_type := case tg_table_name
    when 'clients' then 'client'
    when 'client_services' then 'client_service'
    when 'charges' then 'charge'
    when 'expenses' then 'expense'
    when 'domains' then 'domain'
    when 'own_products' then 'product'
  end;
  if v_entity_type = 'client' then
    v_client_id := case when tg_op = 'DELETE' then null else v_entity_id end;
  end if;
  v_label := coalesce(
    v_new ->> 'name', v_old ->> 'name',
    v_new ->> 'description', v_old ->> 'description',
    v_new ->> 'domain', v_old ->> 'domain',
    'Registro'
  );

  if tg_op = 'INSERT' then
    v_action := v_entity_type || '.created';
    v_summary := case v_entity_type
      when 'client' then 'Cliente ' || v_label || ' cadastrado'
      when 'client_service' then 'Serviço ' || v_label || ' aplicado ao cliente'
      when 'charge' then 'Cobrança ' || v_label || ' criada'
      when 'expense' then 'Despesa ' || v_label || ' registrada'
      when 'product' then 'Produto próprio ' || v_label || ' cadastrado'
      else 'Domínio ' || v_label || ' adicionado'
    end;
  elsif tg_op = 'DELETE' then
    v_action := v_entity_type || '.deleted';
    v_summary := v_label || ' excluído';
  elsif v_entity_type = 'client_service' and v_old ->> 'status' <> v_new ->> 'status' then
    v_action := v_entity_type || '.' || case when v_new ->> 'status' = 'ended' then 'ended' else 'reactivated' end;
    v_summary := 'Serviço ' || v_label || case when v_new ->> 'status' = 'ended' then ' encerrado' else ' reativado' end;
  elsif v_entity_type = 'charge' and v_old ->> 'status' <> v_new ->> 'status' then
    v_action := v_entity_type || '.' || (v_new ->> 'status');
    v_summary := 'Cobrança ' || v_label || case v_new ->> 'status' when 'paid' then ' paga' else ' cancelada' end;
  elsif v_entity_type = 'charge' and v_old ->> 'delay_recorded_at' is null and v_new ->> 'delay_recorded_at' is not null then
    v_action := 'charge.delay_explained';
    v_summary := 'Motivo do atraso registrado em ' || v_label;
  else
    v_action := v_entity_type || '.updated';
    v_summary := v_label || ' atualizado';
  end if;

  insert into public.activity_events (
    workspace_id, client_id, actor_user_id, entity_type, entity_id, action, summary, event_data
  ) values (
    v_workspace_id,
    v_client_id,
    (select auth.uid()),
    v_entity_type,
    v_entity_id,
    v_action,
    left(v_summary, 240),
    jsonb_build_object('before', v_old, 'after', v_new)
  );

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

create trigger own_products_activity_event after insert or delete or update on public.own_products
for each row execute function private.capture_activity_event();

-- "EXCLUIR TUDO" apaga também os produtos, depois das cobranças que apontam para eles.
create or replace function private.reset_planning_records(p_workspace_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.expense_suggestion_dismissals where workspace_id = p_workspace_id;
  delete from public.own_product_skips where workspace_id = p_workspace_id;
  delete from public.own_products where workspace_id = p_workspace_id;
$$;

comment on table public.own_products is
  'Produtos da própria empresa que geram receita, como um sistema ou um curso (ADR-0043).';
comment on column public.charges.product_id is
  'Produto próprio que gerou a receita; exclui client_id. Só em cobrança paga.';
comment on column public.charges.product_month is
  'Primeiro dia do mês de referência da receita do produto.';
