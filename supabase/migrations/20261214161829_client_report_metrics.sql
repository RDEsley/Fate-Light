-- Relatórios de clientes (ADR-0038), parte 2: números de cada período.
--
-- Uma linha por cliente e período (mês, semana ou a linha de base "antes da gestão"), separada
-- do relatório: o painel de evolução do cliente lê daqui e não depende de existir relatório.
--
-- Estes números vêm de fora (Google Ads, CRM do cliente) e não são derivados de nada que o
-- Fate Light registre, por isso têm tabela própria — diferente do painel financeiro, que é
-- consulta (data-model, "Dados que não terão tabela"). Custo por resultado e ROAS continuam
-- derivados: só gasto, resultados e receita são gravados.
--
-- `spend` é o investimento real na plataforma de anúncios no período. NÃO é a verba de mídia
-- cobrada (`charge_lines` de natureza `managed_media`): verba cobrada e gasto real diferem por
-- sobra, atraso e ajuste do Google, e um nunca substitui o outro.
--
-- `breakdowns` guarda os detalhes que só são lidos junto com o período (canais, serviços,
-- regiões, produtos). O formato é validado pelo zod da aplicação; aqui o banco garante que é
-- um objeto e que tem tamanho limitado. `internal_note` é a anotação do mês (o que mudou no
-- negócio do cliente) e nunca aparece no relatório.
--
-- Reversão:
--   drop table public.client_report_metrics;

create table public.client_report_metrics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  client_id uuid not null,
  period_kind text not null,
  period_start date not null,
  period_end date not null,
  spend numeric(15,2),
  impressions bigint,
  clicks bigint,
  conversions numeric(12,4),
  revenue numeric(15,2),
  breakdowns jsonb not null default '{}'::jsonb,
  internal_note text,
  source text not null default 'manual',
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  created_by uuid not null default auth.uid(),
  updated_by uuid not null default auth.uid(),
  constraint client_report_metrics_workspace_id_id_unique unique (workspace_id, id),
  constraint client_report_metrics_period_unique
    unique (workspace_id, client_id, period_kind, period_start),
  constraint client_report_metrics_client_fk
    foreign key (workspace_id, client_id)
    references public.clients (workspace_id, id)
    on delete restrict,
  constraint client_report_metrics_kind_check
    check (period_kind in ('month', 'week', 'baseline')),
  -- Mês é o mês civil inteiro; semana vai de segunda a domingo; a linha de base é livre.
  constraint client_report_metrics_period_check check (
    (
      period_kind = 'month'
      and extract(day from period_start) = 1
      and period_end = (period_start + interval '1 month')::date - 1
    )
    or (
      period_kind = 'week'
      and extract(isodow from period_start) = 1
      and period_end = period_start + 6
    )
    or (period_kind = 'baseline' and period_end >= period_start)
  ),
  constraint client_report_metrics_values_check check (
    (spend is null or spend >= 0)
    and (impressions is null or impressions >= 0)
    and (clicks is null or clicks >= 0)
    and (conversions is null or conversions >= 0)
    and (revenue is null or revenue >= 0)
  ),
  constraint client_report_metrics_breakdowns_check check (
    jsonb_typeof(breakdowns) = 'object' and pg_column_size(breakdowns) <= 32768
  ),
  constraint client_report_metrics_note_check
    check (internal_note is null or char_length(internal_note) <= 2000),
  constraint client_report_metrics_source_check check (source in ('import', 'manual'))
);

-- Uma linha de base por cliente: é o ponto de comparação "antes da gestão".
create unique index client_report_metrics_one_baseline_idx
  on public.client_report_metrics (workspace_id, client_id)
  where period_kind = 'baseline';

comment on table public.client_report_metrics is
  'Números de cada período do cliente (gasto real em anúncios, resultados, receita) e a linha de base.';
comment on column public.client_report_metrics.spend is
  'Investimento real na plataforma de anúncios; não é a verba de mídia cobrada (managed_media).';
comment on column public.client_report_metrics.internal_note is
  'Anotação interna do mês; nunca entra no relatório enviado ao cliente.';

create trigger client_report_metrics_set_updated_at
before update on public.client_report_metrics
for each row execute function private.set_updated_at();
create trigger client_report_metrics_set_updated_by
before update on public.client_report_metrics
for each row execute function private.set_operational_updated_by();

alter table public.client_report_metrics enable row level security;
alter table public.client_report_metrics force row level security;

revoke all on table public.client_report_metrics from public, anon, authenticated;
grant select, delete on table public.client_report_metrics to authenticated;
grant insert (
  workspace_id, client_id, period_kind, period_start, period_end, spend, impressions, clicks,
  conversions, revenue, breakdowns, internal_note, source
) on table public.client_report_metrics to authenticated;
grant update (
  spend, impressions, clicks, conversions, revenue, breakdowns, internal_note, source
) on table public.client_report_metrics to authenticated;

create policy client_report_metrics_select_active_owner
on public.client_report_metrics for select to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));
create policy client_report_metrics_insert_active_owner
on public.client_report_metrics for insert to authenticated
with check (
  (select private.is_active_workspace_owner(workspace_id))
  and created_by = (select auth.uid())
  and updated_by = (select auth.uid())
);
create policy client_report_metrics_update_active_owner
on public.client_report_metrics for update to authenticated
using ((select private.is_active_workspace_owner(workspace_id)))
with check (
  (select private.is_active_workspace_owner(workspace_id))
  and updated_by = (select auth.uid())
);
create policy client_report_metrics_delete_active_owner
on public.client_report_metrics for delete to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));
