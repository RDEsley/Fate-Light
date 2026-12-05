-- Três chaves estrangeiras compostas sem índice que comece pelas mesmas colunas (aviso
-- 0001 do Supabase). Sem ele, apagar uma cobrança ou um cliente varre a tabela filha
-- inteira para aplicar o ON DELETE.

-- Cobrança de origem do valor adicional. O índice antigo só tinha source_charge_id; o
-- novo cobre a chave inteira e fica parcial, porque quase toda cobrança não tem origem.
drop index if exists public.charges_source_charge_idx;
create index charges_workspace_source_charge_idx
  on public.charges (workspace_id, source_charge_id)
  where source_charge_id is not null;

create index whatsapp_deliveries_workspace_charge_idx
  on public.whatsapp_reminder_deliveries (workspace_id, charge_id);

create index whatsapp_deliveries_workspace_client_idx
  on public.whatsapp_reminder_deliveries (workspace_id, client_id);
