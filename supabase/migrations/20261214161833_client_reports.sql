-- Relatórios de clientes (ADR-0038), parte 3: o relatório entregue e o PDF final.
--
-- `client_reports` é o documento de um cliente num período: modelo, situação (rascunho,
-- revisado, enviado), data de envio e os textos editáveis (destaque, ações com frente de
-- trabalho e resultado, próximos passos). Os números ficam em `client_report_metrics`; o
-- relatório só os referencia pelo período.
--
-- O status "enviado" é o que apaga o lembrete derivado do período (ADR-0039), por isso exige
-- `sent_on`. Relatório enviado não é excluído: para corrigir, volta para revisado.
--
-- `client_report_documents` guarda cada PDF anexado como versão imutável. Enviar outro PDF
-- cria a versão seguinte e mantém a anterior; a mais nova é a vigente. Só PDF: HTML exigiria
-- servir conteúdo ativo do mesmo domínio, e o bucket privado já não aceita esse tipo.
--
-- Reversão:
--   drop table public.client_report_documents;
--   drop table public.client_reports;

create table public.client_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  client_id uuid not null,
  period_kind text not null,
  period_start date not null,
  period_end date not null,
  template text not null default 'local_service',
  status text not null default 'draft',
  sent_on date,
  highlight text,
  actions jsonb not null default '[]'::jsonb,
  next_steps jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  created_by uuid not null default auth.uid(),
  updated_by uuid not null default auth.uid(),
  constraint client_reports_workspace_id_id_unique unique (workspace_id, id),
  constraint client_reports_period_unique
    unique (workspace_id, client_id, period_kind, period_start),
  constraint client_reports_client_fk
    foreign key (workspace_id, client_id)
    references public.clients (workspace_id, id)
    on delete restrict,
  constraint client_reports_kind_check check (period_kind in ('month', 'week')),
  constraint client_reports_period_check check (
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
  ),
  constraint client_reports_template_check check (template in ('local_service', 'ecommerce')),
  constraint client_reports_status_check check (status in ('draft', 'reviewed', 'sent')),
  constraint client_reports_sent_check check ((status = 'sent') = (sent_on is not null)),
  constraint client_reports_highlight_check
    check (highlight is null or char_length(highlight) <= 1200),
  constraint client_reports_actions_check check (
    jsonb_typeof(actions) = 'array'
    and jsonb_array_length(actions) <= 20
    and pg_column_size(actions) <= 32768
  ),
  constraint client_reports_next_steps_check check (
    jsonb_typeof(next_steps) = 'array'
    and jsonb_array_length(next_steps) <= 10
    and pg_column_size(next_steps) <= 16384
  )
);

create index client_reports_workspace_status_idx
  on public.client_reports (workspace_id, status, period_start desc);

comment on table public.client_reports is
  'Relatório de um cliente num período: modelo, situação, envio e textos editáveis.';

create trigger client_reports_set_updated_at
before update on public.client_reports
for each row execute function private.set_updated_at();
create trigger client_reports_set_updated_by
before update on public.client_reports
for each row execute function private.set_operational_updated_by();

alter table public.client_reports enable row level security;
alter table public.client_reports force row level security;

revoke all on table public.client_reports from public, anon, authenticated;
grant select, delete on table public.client_reports to authenticated;
grant insert (
  workspace_id, client_id, period_kind, period_start, period_end, template, status, sent_on,
  highlight, actions, next_steps
) on table public.client_reports to authenticated;
grant update (template, status, sent_on, highlight, actions, next_steps)
  on table public.client_reports to authenticated;

create policy client_reports_select_active_owner
on public.client_reports for select to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));
create policy client_reports_insert_active_owner
on public.client_reports for insert to authenticated
with check (
  (select private.is_active_workspace_owner(workspace_id))
  and created_by = (select auth.uid())
  and updated_by = (select auth.uid())
);
create policy client_reports_update_active_owner
on public.client_reports for update to authenticated
using ((select private.is_active_workspace_owner(workspace_id)))
with check (
  (select private.is_active_workspace_owner(workspace_id))
  and updated_by = (select auth.uid())
);
-- Enviado é histórico do que o cliente recebeu: só sai depois de voltar para revisado.
create policy client_reports_delete_unsent_active_owner
on public.client_reports for delete to authenticated
using ((select private.is_active_workspace_owner(workspace_id)) and status <> 'sent');

create table public.client_report_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  report_id uuid not null,
  version integer not null,
  bucket text not null default 'workspace-documents',
  object_path text not null,
  mime_type text not null default 'application/pdf',
  size_bytes bigint not null,
  checksum_sha256 text not null,
  created_at timestamptz not null default statement_timestamp(),
  created_by uuid not null default auth.uid(),
  constraint client_report_documents_report_fk
    foreign key (workspace_id, report_id)
    references public.client_reports (workspace_id, id)
    on delete cascade,
  constraint client_report_documents_version_unique unique (workspace_id, report_id, version),
  constraint client_report_documents_path_unique unique (bucket, object_path),
  constraint client_report_documents_version_check check (version between 1 and 999),
  constraint client_report_documents_bucket_check check (bucket = 'workspace-documents'),
  constraint client_report_documents_path_check
    check (object_path like workspace_id::text || '/reports/%'),
  constraint client_report_documents_mime_check check (mime_type = 'application/pdf'),
  constraint client_report_documents_size_check check (size_bytes between 1 and 4194304),
  constraint client_report_documents_checksum_check check (checksum_sha256 ~ '^[0-9a-f]{64}$')
);

comment on table public.client_report_documents is
  'Versões imutáveis do PDF final de cada relatório; a de maior número é a vigente.';

alter table public.client_report_documents enable row level security;
alter table public.client_report_documents force row level security;

revoke all on table public.client_report_documents from public, anon, authenticated;
grant select on table public.client_report_documents to authenticated;
grant insert (workspace_id, report_id, version, object_path, size_bytes, checksum_sha256)
  on table public.client_report_documents to authenticated;

create policy client_report_documents_select_active_owner
on public.client_report_documents for select to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));
create policy client_report_documents_insert_active_owner
on public.client_report_documents for insert to authenticated
with check (
  (select private.is_active_workspace_owner(workspace_id))
  and created_by = (select auth.uid())
);
