import type { IconName } from "@/components/ui/icon";

/** Tipos de registro da planilha, na ordem em que fazem sentido para quem confere. */
export const importKinds = [
  { icon: "users", key: "clients", label: "Clientes", singular: "cliente" },
  { icon: "building", key: "entities", label: "Empresas/marcas", singular: "empresa/marca" },
  { icon: "briefcase", key: "services", label: "Serviços", singular: "serviço" },
  { icon: "receipt", key: "charges", label: "Cobranças", singular: "cobrança" },
  { icon: "wallet", key: "expenses", label: "Despesas", singular: "despesa" },
  { icon: "globe", key: "domains", label: "Domínios", singular: "domínio" },
] as const satisfies readonly { icon: IconName; key: string; label: string; singular: string }[];

export function countLabel(count: number, singular: string, plural: string) {
  return `${count.toLocaleString("pt-BR")} ${count === 1 ? singular : plural}`;
}

/** "2 clientes", "1 cobrança": só os tipos que entraram, com nome em português. */
export function importSummary(counts: unknown) {
  if (!counts || typeof counts !== "object" || Array.isArray(counts)) return [];
  const values = counts as Record<string, unknown>;
  return importKinds.flatMap(({ icon, key, label, singular }) => {
    const count = Number(values[key] ?? 0);
    return count > 0 ? [{ icon, key, text: countLabel(count, singular, label.toLowerCase()) }] : [];
  });
}
