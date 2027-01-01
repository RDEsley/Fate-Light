-- Sugestões de recorrência dispensadas. A sugestão é calculada na leitura; só a dispensa é
-- gravada, pela assinatura da despesa (cliente + descrição normalizada), para não voltar.

create table public.expense_suggestion_dismissals (
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  signature text not null,
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid(),
  primary key (workspace_id, signature),
  constraint expense_suggestion_dismissals_signature_check
    check (char_length(signature) between 3 and 260)
);

alter table public.expense_suggestion_dismissals enable row level security;
alter table public.expense_suggestion_dismissals force row level security;

revoke all on table public.expense_suggestion_dismissals from public, anon, authenticated;
grant select on table public.expense_suggestion_dismissals to authenticated;
grant insert (workspace_id, signature) on table public.expense_suggestion_dismissals
  to authenticated;

create policy expense_suggestion_dismissals_select_owner
on public.expense_suggestion_dismissals for select to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));

create policy expense_suggestion_dismissals_insert_owner
on public.expense_suggestion_dismissals for insert to authenticated
with check (
  (select private.is_active_workspace_owner(workspace_id))
  and created_by = (select auth.uid())
);

comment on table public.expense_suggestion_dismissals is
  'Sugestões de transformar despesas repetidas em recorrentes que o usuário dispensou.';

-- "EXCLUIR TUDO" (vigente: 20261214161840) passa a limpar também os registros de planejamento,
-- por uma rotina própria: as próximas tabelas entram nela sem copiar a função inteira de novo.
create function private.reset_planning_records(p_workspace_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.expense_suggestion_dismissals where workspace_id = p_workspace_id;
$$;

revoke all on function private.reset_planning_records(uuid) from public, anon, authenticated;

create or replace function public.reset_current_workspace_operational_data(p_confirmation text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_workspace_id uuid;
  v_counts jsonb;
begin
  -- Comparar com <> deixava passar a confirmação nula.
  if p_confirmation is distinct from 'EXCLUIR TUDO' then
    raise invalid_parameter_value using message = 'invalid confirmation';
  end if;

  select member.workspace_id
  into v_workspace_id
  from public.workspace_members as member
  join public.workspaces as workspace on workspace.id = member.workspace_id
  join public.profiles as profile on profile.id = member.user_id
  where member.user_id = v_user_id
    and member.role = 'owner'
    and member.status = 'active'
    and workspace.status = 'active'
    and profile.account_status = 'active'
  limit 1
  for update of workspace;

  if v_user_id is null or v_workspace_id is null then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  select jsonb_build_object(
    'clients', (select count(*) from public.clients where workspace_id = v_workspace_id),
    'services', (select count(*) from public.client_services where workspace_id = v_workspace_id),
    'charges', (select count(*) from public.charges where workspace_id = v_workspace_id),
    'expenses', (select count(*) from public.expenses where workspace_id = v_workspace_id),
    'domains', (select count(*) from public.domains where workspace_id = v_workspace_id),
    'activities', (select count(*) from public.activity_events where workspace_id = v_workspace_id)
  ) into v_counts;

  delete from public.manual_alerts where workspace_id = v_workspace_id;
  delete from public.charges where workspace_id = v_workspace_id;
  delete from public.expenses where workspace_id = v_workspace_id;
  delete from public.domains where workspace_id = v_workspace_id;
  delete from public.client_services where workspace_id = v_workspace_id;
  delete from public.client_contacts where workspace_id = v_workspace_id;
  delete from public.client_contracts where workspace_id = v_workspace_id;
  -- Documentos saem em cascata com o relatório.
  delete from public.client_reports where workspace_id = v_workspace_id;
  delete from public.client_report_metrics where workspace_id = v_workspace_id;
  delete from public.client_report_settings where workspace_id = v_workspace_id;
  delete from public.client_entities where workspace_id = v_workspace_id;
  delete from public.clients where workspace_id = v_workspace_id;
  delete from public.services where workspace_id = v_workspace_id;
  delete from public.vendors where workspace_id = v_workspace_id;
  delete from public.expense_categories where workspace_id = v_workspace_id;
  perform private.reset_planning_records(v_workspace_id);
  delete from public.import_jobs where workspace_id = v_workspace_id;
  delete from public.audit_events where workspace_id = v_workspace_id;
  delete from public.activity_events where workspace_id = v_workspace_id;

  return v_counts;
end;
$$;
