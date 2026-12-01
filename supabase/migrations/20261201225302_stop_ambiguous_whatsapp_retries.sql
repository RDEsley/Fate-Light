-- Sem resposta da Meta, a mensagem pode ter sido aceita: repetir o envio cobraria o cliente duas
-- vezes. O resultado passa a dizer se a falha pode ser repetida; a incerta esgota as tentativas.
drop function public.record_whatsapp_send_result(uuid, text, text);

create function public.record_whatsapp_send_result(
  p_delivery_id uuid,
  p_wa_message_id text default null,
  p_error_message text default null,
  p_retry boolean default true
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.whatsapp_reminder_deliveries
  set
    status = case when p_wa_message_id is null then 'failed' else 'sent' end,
    attempts = case
      when p_wa_message_id is null and not coalesce(p_retry, true) then greatest(attempts, 3)
      else attempts
    end,
    wa_message_id = p_wa_message_id,
    error_message = left(p_error_message, 500),
    sent_at = case when p_wa_message_id is null then null else statement_timestamp() end,
    status_at = statement_timestamp()
  where id = p_delivery_id
    and status = 'sending';
$$;

revoke all on function public.record_whatsapp_send_result(uuid, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.record_whatsapp_send_result(uuid, text, text, boolean)
  to service_role;

-- Sem uso no app, que quita em lote cobrança a cobrança. Continuava exposta na API e quitava sem
-- agendar o próximo ciclo, tirando o serviço da agenda.
drop function public.settle_client_service_charges(uuid, text);
