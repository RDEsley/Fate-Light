-- Relatórios de clientes (ADR-0038, fase 2): período "ciclo de cobrança".
--
-- Parte dos clientes é acompanhada no ciclo da fatura, não no mês civil: começa no dia de ciclo
-- e termina na véspera do mesmo dia no mês seguinte (14/11 a 13/12). O dia fica na
-- configuração do cliente (`cycle_start_day`, 1 a 28: todo mês tem esse dia, então o ciclo
-- nunca precisa encolher em fevereiro).
--
-- O formato do intervalo é verificado por check (mesma regra para números e relatório). O
-- alinhamento com o dia do cliente depende de outra tabela, então fica num gatilho: ciclo de
-- cliente sem dia configurado, ou começando em outro dia, é recusado. Trocar o dia depois não
-- invalida ciclos antigos; só os novos seguem o dia atual.
--
-- Reversão:
--   drop trigger client_report_metrics_cycle_alignment on public.client_report_metrics;
--   drop trigger client_reports_cycle_alignment on public.client_reports;
--   drop function private.check_report_cycle_alignment();
--   delete from public.client_report_metrics where period_kind = 'cycle';
--   delete from public.client_reports where period_kind = 'cycle';
--   alter table public.client_report_metrics drop constraint client_report_metrics_kind_check,
--     add constraint client_report_metrics_kind_check
--       check (period_kind in ('month', 'week', 'baseline'));
--   (idem para client_report_metrics_period_check, client_reports_kind_check e
--    client_reports_period_check, com as definições de 20261214161829 e 20261214161833)
--   revoke update (cycle_start_day), insert (cycle_start_day)
--     on public.client_report_settings from authenticated;
--   alter table public.client_report_settings drop column cycle_start_day;

alter table public.client_report_settings
  add column cycle_start_day smallint,
  add constraint client_report_settings_cycle_day_check
    check (cycle_start_day is null or cycle_start_day between 1 and 28);

comment on column public.client_report_settings.cycle_start_day is
  'Dia em que começa o ciclo de cobrança do cliente (1 a 28). Vazio: relatórios por mês civil.';

grant insert (cycle_start_day), update (cycle_start_day)
  on table public.client_report_settings to authenticated;

alter table public.client_report_metrics
  drop constraint client_report_metrics_kind_check,
  drop constraint client_report_metrics_period_check,
  add constraint client_report_metrics_kind_check
    check (period_kind in ('month', 'week', 'cycle', 'baseline')),
  -- Ciclo: do dia de ciclo até a véspera do mesmo dia no mês seguinte.
  add constraint client_report_metrics_period_check check (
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
    or (
      period_kind = 'cycle'
      and extract(day from period_start) between 1 and 28
      and period_end = (period_start + interval '1 month')::date - 1
    )
    or (period_kind = 'baseline' and period_end >= period_start)
  );

alter table public.client_reports
  drop constraint client_reports_kind_check,
  drop constraint client_reports_period_check,
  add constraint client_reports_kind_check check (period_kind in ('month', 'week', 'cycle')),
  add constraint client_reports_period_check check (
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
    or (
      period_kind = 'cycle'
      and extract(day from period_start) between 1 and 28
      and period_end = (period_start + interval '1 month')::date - 1
    )
  );

-- `security definer` só para ler a configuração do cliente mesmo quando quem grava não a
-- enxerga por RLS (a importação pela API roda como dono das tabelas). Não devolve nada além de
-- aceitar ou recusar a linha.
create or replace function private.check_report_cycle_alignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day smallint;
begin
  if new.period_kind <> 'cycle' then
    return new;
  end if;
  select settings.cycle_start_day
  into v_day
  from public.client_report_settings as settings
  where settings.workspace_id = new.workspace_id
    and settings.client_id = new.client_id;
  if v_day is null or extract(day from new.period_start) <> v_day then
    raise check_violation using
      message = 'report cycle does not match the client cycle day',
      constraint = 'report_cycle_alignment';
  end if;
  return new;
end;
$$;

revoke all on function private.check_report_cycle_alignment() from public, anon, authenticated;

create trigger client_report_metrics_cycle_alignment
before insert or update of period_kind, period_start on public.client_report_metrics
for each row execute function private.check_report_cycle_alignment();

create trigger client_reports_cycle_alignment
before insert or update of period_kind, period_start on public.client_reports
for each row execute function private.check_report_cycle_alignment();
