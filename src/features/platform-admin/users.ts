import { z } from "zod";

/** Linha de `admin_list_users`: só dados de conta e uso agregado, nada financeiro (ADR-0004). */
export type PlatformUser = {
  account_status: string | null;
  banned_until: string | null;
  clients_count: number | null;
  created_at: string | null;
  email: string | null;
  email_confirmed_at: string | null;
  full_name: string | null;
  is_platform_admin: boolean | null;
  last_seen_at: string | null;
  last_sign_in_at: string | null;
  phone: string | null;
  user_id: string;
  workspace_name: string | null;
  workspace_status: string | null;
};

export type PlatformUserState = "active" | "blocked" | "deletion" | "onboarding";

export const platformUserFilters = [
  { label: "Todos", value: "all" },
  { label: "Ativos", value: "active" },
  { label: "Bloqueados", value: "blocked" },
  { label: "Sem cadastro concluído", value: "onboarding" },
  { label: "Exclusão agendada", value: "deletion" },
] as const;

export type PlatformUserFilter = (typeof platformUserFilters)[number]["value"];

export function platformUserState(user: Pick<PlatformUser, "account_status">): PlatformUserState {
  switch (user.account_status) {
    case "active":
      return "active";
    case "suspended":
      return "blocked";
    case "deletion_pending":
    case "deleted":
      return "deletion";
    default:
      return "onboarding";
  }
}

export const platformUserStateLabel: Record<PlatformUserState, string> = {
  active: "Ativo",
  blocked: "Bloqueado",
  deletion: "Exclusão agendada",
  onboarding: "Cadastro incompleto",
};

export function parsePlatformUserFilter(value: string | undefined): PlatformUserFilter {
  return platformUserFilters.some((filter) => filter.value === value)
    ? (value as PlatformUserFilter)
    : "all";
}

/** Busca sem acento e sem diferenciar maiúsculas, em nome, e-mail, telefone e empresa. */
export function filterPlatformUsers(
  users: PlatformUser[],
  filter: PlatformUserFilter,
  query: string,
): PlatformUser[] {
  const needle = normalize(query);
  return users.filter((user) => {
    if (filter !== "all" && platformUserState(user) !== filter) return false;
    if (!needle) return true;
    return [user.full_name, user.email, user.phone, user.workspace_name].some((value) =>
      normalize(value ?? "").includes(needle),
    );
  });
}

export function countPlatformUsers(users: PlatformUser[], today: Date) {
  const recentLimit = today.getTime() - 30 * 24 * 60 * 60 * 1000;
  const counts = { active: 0, blocked: 0, deletion: 0, newLast30Days: 0, onboarding: 0 };
  for (const user of users) {
    counts[platformUserState(user)] += 1;
    if (user.created_at && Date.parse(user.created_at) >= recentLimit) counts.newLast30Days += 1;
  }
  return { ...counts, total: users.length };
}

/**
 * Conta sem empresa (não passou do onboarding) pode ser apagada na hora. Conta com empresa tem
 * registros financeiros com retenção e histórico: a exclusão é agendada (ADR-0041).
 */
export function canDeleteImmediately(user: Pick<PlatformUser, "workspace_name">) {
  return !user.workspace_name;
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

export const adminReasonSchema = z
  .string()
  .trim()
  .min(3, "Explique o motivo em pelo menos 3 caracteres.")
  .max(500, "Use até 500 caracteres.");

export const adminUserIdSchema = z.string().uuid();

export const adminProfileSchema = z.object({
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido.").max(254),
  fullName: z.string().trim().min(2, "Informe o nome (2 a 120 caracteres).").max(120),
  phone: z
    .string()
    .trim()
    .max(32)
    .refine((value) => value === "" || value.length >= 7, "Telefone com 7 a 32 caracteres."),
});

/** A mesma regra do cadastro: 8 a 72 caracteres (limite do bcrypt no Supabase Auth). */
export const adminPasswordSchema = z
  .string()
  .min(8, "A senha precisa de 8 a 72 caracteres.")
  .max(72, "A senha precisa de 8 a 72 caracteres.");

/** Arquivos que o banco listou para remover, agrupados por bucket. */
export function readPurgedFiles(data: unknown): Map<string, string[]> {
  const files = new Map<string, string[]>();
  const list =
    data && typeof data === "object" && "files" in data && Array.isArray(data.files)
      ? data.files
      : [];
  for (const file of list) {
    if (!file || typeof file !== "object") continue;
    const bucket = "bucket" in file ? file.bucket : null;
    const name = "name" in file ? file.name : null;
    if (typeof bucket !== "string" || typeof name !== "string") continue;
    files.set(bucket, [...(files.get(bucket) ?? []), name]);
  }
  return files;
}
