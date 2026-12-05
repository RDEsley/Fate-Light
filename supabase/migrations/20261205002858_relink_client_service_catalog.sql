-- Trocar ou revincular o modelo do catálogo de um serviço já aplicado, sem recriar serviço
-- e cobranças. A chave estrangeira composta (workspace_id, service_id) garante que o modelo é
-- do mesmo workspace, e a policy de update continua exigindo o dono ativo. Só o vínculo muda:
-- nome, valores e cobranças seguem como estão.
grant update (service_id) on table public.client_services to authenticated;
