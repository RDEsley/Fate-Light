import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getServerEnvironment } from "@/config/env/server";
import type { Database } from "@/types/database.generated";

/**
 * Cliente com a chave secreta, sem sessão de usuário. Uso restrito ao agendador e ao webhook
 * dos lembretes pelo WhatsApp (ADR-0024) e à API de relatórios (ADR-0040), que só chamam RPCs
 * liberados para `service_role`; a API também grava o PDF num caminho que o banco confere.
 * Também as ações de administração da plataforma (ADR-0041), e só depois de o banco confirmar
 * que quem pede é administrador e de registrar o evento. Nenhuma outra página ou Server Action
 * deve importar este módulo.
 */
export function createAdminSupabaseClient() {
  const environment = getServerEnvironment();
  if (!environment.SUPABASE_SECRET_KEY) return null;

  return createClient<Database>(
    environment.NEXT_PUBLIC_SUPABASE_URL,
    environment.SUPABASE_SECRET_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
