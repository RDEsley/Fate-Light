-- Cobrança manual pelo WhatsApp (ADR-0037): enquanto a API da Meta não está liberada, o usuário
-- envia o lembrete do próprio WhatsApp. O sistema monta a mensagem e só guarda quando ela foi
-- enviada, para ninguém cobrar o mesmo cliente duas vezes no dia.

alter table public.charges add column reminded_at timestamptz;

comment on column public.charges.reminded_at is
  'Último lembrete de pagamento enviado manualmente pelo WhatsApp (ADR-0037).';

grant update (reminded_at) on table public.charges to authenticated;

-- Canal para o cliente mandar o comprovante, escrito no fim da mensagem.
alter table public.whatsapp_reminder_settings
  add column support_contact text,
  add constraint whatsapp_settings_support_contact_check
    check (support_contact is null or char_length(btrim(support_contact)) between 3 and 200);

grant insert (support_contact), update (support_contact)
  on table public.whatsapp_reminder_settings to authenticated;
