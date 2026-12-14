-- Relatórios de clientes (ADR-0038), parte 4: gravação atômica de um arquivo importado.
--
-- O arquivo do relatório traz vários meses de números, a linha de base e os textos do período.
-- A aplicação valida o formato (zod, schema versionado) e manda aqui o resultado normalizado;
-- esta função grava tudo ou nada, para uma importação nunca deixar metade dos meses.
--
-- `security invoker`: roda com as permissões de quem chama, então RLS e grants por coluna
-- continuam valendo. O workspace vem do próprio cliente, que só é visível ao dono ativo.
-- Reimportar o mesmo período atualiza os números (a anotação interna fica). O relatório já
-- enviado não é sobrescrito: o resultado avisa `report_locked`.
--
-- Reversão:
--   drop function public.import_client_report(jsonb);

create or replace function public.import_client_report(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_client_id uuid;
  v_workspace_id uuid;
  v_period jsonb;
  v_report jsonb := p_payload -> 'report';
  v_baseline jsonb := p_payload -> 'baseline';
  v_report_id uuid;
  v_report_locked boolean := false;
  v_count integer := 0;
begin
  if jsonb_typeof(p_payload) is distinct from 'object'
    or jsonb_typeof(p_payload -> 'periods') is distinct from 'array'
    or jsonb_array_length(p_payload -> 'periods') > 36 then
    raise invalid_parameter_value using message = 'invalid report payload';
  end if;

  v_client_id := (p_payload ->> 'client_id')::uuid;
  select client.workspace_id
  into v_workspace_id
  from public.clients as client
  where client.id = v_client_id
    and (select private.is_active_workspace_owner(client.workspace_id));

  if (select auth.uid()) is null or v_workspace_id is null then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  for v_period in select value from jsonb_array_elements(p_payload -> 'periods')
  loop
    insert into public.client_report_metrics as metric (
      workspace_id, client_id, period_kind, period_start, period_end, spend, impressions,
      clicks, conversions, revenue, breakdowns, source
    ) values (
      v_workspace_id, v_client_id, v_period ->> 'period_kind',
      (v_period ->> 'period_start')::date, (v_period ->> 'period_end')::date,
      (v_period ->> 'spend')::numeric, (v_period ->> 'impressions')::bigint,
      (v_period ->> 'clicks')::bigint, (v_period ->> 'conversions')::numeric,
      (v_period ->> 'revenue')::numeric, coalesce(v_period -> 'breakdowns', '{}'::jsonb),
      'import'
    )
    on conflict (workspace_id, client_id, period_kind, period_start) do update
    set
      spend = excluded.spend,
      impressions = excluded.impressions,
      clicks = excluded.clicks,
      conversions = excluded.conversions,
      revenue = excluded.revenue,
      breakdowns = excluded.breakdowns,
      source = 'import';
    v_count := v_count + 1;
  end loop;

  -- A linha de base pode mudar de intervalo; trocar a linha evita liberar update das datas.
  if jsonb_typeof(v_baseline) = 'object' then
    delete from public.client_report_metrics
    where workspace_id = v_workspace_id
      and client_id = v_client_id
      and period_kind = 'baseline';

    insert into public.client_report_metrics (
      workspace_id, client_id, period_kind, period_start, period_end, spend, impressions,
      clicks, conversions, revenue, breakdowns, source
    ) values (
      v_workspace_id, v_client_id, 'baseline',
      (v_baseline ->> 'period_start')::date, (v_baseline ->> 'period_end')::date,
      (v_baseline ->> 'spend')::numeric, (v_baseline ->> 'impressions')::bigint,
      (v_baseline ->> 'clicks')::bigint, (v_baseline ->> 'conversions')::numeric,
      (v_baseline ->> 'revenue')::numeric, '{}'::jsonb, 'import'
    );
  end if;

  if jsonb_typeof(v_report) = 'object' then
    select report.id, report.status = 'sent'
    into v_report_id, v_report_locked
    from public.client_reports as report
    where report.workspace_id = v_workspace_id
      and report.client_id = v_client_id
      and report.period_kind = v_report ->> 'period_kind'
      and report.period_start = (v_report ->> 'period_start')::date
    for update;

    if v_report_id is null then
      insert into public.client_reports (
        workspace_id, client_id, period_kind, period_start, period_end, template, highlight,
        actions, next_steps
      ) values (
        v_workspace_id, v_client_id, v_report ->> 'period_kind',
        (v_report ->> 'period_start')::date, (v_report ->> 'period_end')::date,
        v_report ->> 'template', nullif(v_report ->> 'highlight', ''),
        coalesce(v_report -> 'actions', '[]'::jsonb),
        coalesce(v_report -> 'next_steps', '[]'::jsonb)
      )
      returning id into v_report_id;
    elsif not v_report_locked then
      update public.client_reports
      set
        template = v_report ->> 'template',
        highlight = nullif(v_report ->> 'highlight', ''),
        actions = coalesce(v_report -> 'actions', '[]'::jsonb),
        next_steps = coalesce(v_report -> 'next_steps', '[]'::jsonb)
      where workspace_id = v_workspace_id
        and id = v_report_id;
    end if;
  end if;

  return jsonb_build_object(
    'periods', v_count,
    'report_id', v_report_id,
    'report_locked', coalesce(v_report_locked, false)
  );
end;
$$;

revoke all on function public.import_client_report(jsonb) from public, anon, authenticated;
grant execute on function public.import_client_report(jsonb) to authenticated;
