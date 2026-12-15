// Concede o papel de administrador da plataforma a uma conta existente (ADR-0004 e ADR-0041).
// Não há tela para isso de propósito: quem concede é quem tem a chave secreta do projeto.
//
//   node --env-file=.env.local scripts/grant-platform-admin.mjs pessoa@exemplo.com
//
// Lê NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY do ambiente e nunca imprime a chave.
import { createClient } from "@supabase/supabase-js";

const email = process.argv[2]?.trim().toLowerCase();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

if (!email || !email.includes("@")) {
  console.error("Uso: node --env-file=.env.local scripts/grant-platform-admin.mjs <email>");
  process.exit(1);
}
if (!url || !secret) {
  console.error("Faltam NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SECRET_KEY no ambiente.");
  process.exit(1);
}

const supabase = createClient(url, secret, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const { data, error } = await supabase.rpc("grant_platform_admin", { p_email: email });

if (error) {
  console.error(`Não foi possível conceder: ${error.message}`);
  process.exit(1);
}
if (data === "not_found") {
  console.error("Nenhuma conta com este e-mail.");
  process.exit(1);
}
console.log("Pronto: a conta agora é administradora da plataforma. Recarregue o sistema.");
