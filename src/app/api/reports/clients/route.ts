import { apiJson, authenticateApiRequest, rpcErrorResponse } from "@/features/api-keys/http";

export const dynamic = "force-dynamic";

/**
 * Clientes com relatório configurado no workspace da chave (ADR-0038, fase 2): o agente usa o
 * `report_key` no arquivo e o `cycle_start_day` para fechar o período certo.
 */
export async function GET(request: Request) {
  const auth = authenticateApiRequest(request);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.supabase.rpc("api_list_report_clients", {
    p_key_hash: auth.keyHash,
  });
  if (error) return rpcErrorResponse(error);
  return apiJson({ clients: Array.isArray(data) ? data : [] });
}
