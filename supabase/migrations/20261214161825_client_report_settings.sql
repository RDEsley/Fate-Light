-- Relatórios de clientes (ADR-0038), parte 1: configuração por cliente.
--
-- Uma linha por cliente com o que o módulo precisa saber dele e que não é cadastro:
-- * `report_key`: código estável que o arquivo de importação usa para achar o cliente. Nome
--   muda, tem acento e se repete; o código é escolhido uma vez e não sai do Fate Light.
-- * `template`: modelo do relatório (serviço local mede contatos; e-commerce mede vendas/ROAS).
-- * `management_started_on`: início da gestão, quando diferente do contrato ou do 1º pagamento.
-- * Meta do cliente (`target_cost_per_result`, `target_roas`): o que ele aceita pagar por
--   resultado. Aparece no relatório, então não é dado interno.
-- * Lembrete de envio (ADR-0039): derivado na Central de atenção, nada é gravado em
--   `manual_alerts`. `reminder_active_from` marca quando o lembrete foi ligado, para não
--   cobrar relatórios de meses anteriores à configuração.
--
-- Fica fora de `clients` de propósito: o cadastro do cliente não ganha colunas de um módulo
-- opcional, e transferir/consolidar clientes não precisa conhecê-lo.
--
-- Reversão:
--   drop table public.client_report_settings;

create table public.client_report_settings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  client_id uuid not null,
  report_key text not null,
  template text not null default 'local_service',
  management_started_on date,
  target_cost_per_result numeric(15,2),
  target_roas numeric(7,4),
  reminder_frequency text not null default 'off',
  reminder_anchor text not null default 'billing',
  reminder_day_of_month smallint,
  reminder_weekday smallint,
  reminder_lead_days smallint not null default 1,
  reminder_active_from date,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  created_by uuid not null default auth.uid(),
  updated_by uuid not null default auth.uid(),
  constraint client_report_settings_workspace_id_id_unique unique (workspace_id, id),
  constraint client_report_settings_client_unique unique (workspace_id, client_id),
  constraint client_report_settings_key_unique unique (workspace_id, report_key),
  constraint client_report_settings_client_fk
    foreign key (workspace_id, client_id)
    references public.clients (workspace_id, id)
    on delete restrict,
  -- Minúsculas, dígitos e hífen: vai em nome de arquivo e de pasta sem escapar nada.
  constraint client_report_settings_key_check
    check (report_key ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  constraint client_report_settings_template_check
    check (template in ('local_service', 'ecommerce')),
  constraint client_report_settings_target_cost_check
    check (target_cost_per_result is null or target_cost_per_result > 0),
  constraint client_report_settings_target_roas_check
    check (target_roas is null or target_roas > 0),
  constraint client_report_settings_frequency_check
    check (reminder_frequency in ('off', 'monthly', 'weekly')),
  constraint client_report_settings_anchor_check
    check (reminder_anchor in ('billing', 'day_of_month', 'weekday')),
  -- Semanal só combina com dia da semana; mensal, com vencimento ou dia fixo.
  constraint client_report_settings_anchor_frequency_check check (
    reminder_frequency = 'off'
    or (reminder_frequency = 'weekly' and reminder_anchor = 'weekday')
    or (reminder_frequency = 'monthly' and reminder_anchor in ('billing', 'day_of_month'))
  ),
  constraint client_report_settings_day_check
    check (reminder_day_of_month is null or reminder_day_of_month between 1 and 31),
  -- 1 = segunda ... 7 = domingo (ISO 8601).
  constraint client_report_settings_weekday_check
    check (reminder_weekday is null or reminder_weekday between 1 and 7),
  constraint client_report_settings_anchor_value_check check (
    reminder_frequency = 'off'
    or (reminder_anchor = 'day_of_month' and reminder_day_of_month is not null)
    or (reminder_anchor = 'weekday' and reminder_weekday is not null)
    or reminder_anchor = 'billing'
  ),
  constraint client_report_settings_lead_check check (reminder_lead_days between 0 and 15),
  constraint client_report_settings_active_from_check
    check (reminder_frequency = 'off' or reminder_active_from is not null)
);

comment on table public.client_report_settings is
  'Configuração de relatórios por cliente: código de importação, modelo, metas e lembrete de envio.';

create trigger client_report_settings_set_updated_at
before update on public.client_report_settings
for each row execute function private.set_updated_at();
create trigger client_report_settings_set_updated_by
before update on public.client_report_settings
for each row execute function private.set_operational_updated_by();

alter table public.client_report_settings enable row level security;
alter table public.client_report_settings force row level security;

revoke all on table public.client_report_settings from public, anon, authenticated;
grant select on table public.client_report_settings to authenticated;
grant insert (
  workspace_id, client_id, report_key, template, management_started_on, target_cost_per_result,
  target_roas, reminder_frequency, reminder_anchor, reminder_day_of_month, reminder_weekday,
  reminder_lead_days, reminder_active_from
) on table public.client_report_settings to authenticated;
grant update (
  report_key, template, management_started_on, target_cost_per_result, target_roas,
  reminder_frequency, reminder_anchor, reminder_day_of_month, reminder_weekday,
  reminder_lead_days, reminder_active_from
) on table public.client_report_settings to authenticated;

create policy client_report_settings_select_active_owner
on public.client_report_settings for select to authenticated
using ((select private.is_active_workspace_owner(workspace_id)));
create policy client_report_settings_insert_active_owner
on public.client_report_settings for insert to authenticated
with check (
  (select private.is_active_workspace_owner(workspace_id))
  and created_by = (select auth.uid())
  and updated_by = (select auth.uid())
);
create policy client_report_settings_update_active_owner
on public.client_report_settings for update to authenticated
using ((select private.is_active_workspace_owner(workspace_id)))
with check (
  (select private.is_active_workspace_owner(workspace_id))
  and updated_by = (select auth.uid())
);
