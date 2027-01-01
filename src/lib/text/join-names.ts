import { foldSearchText } from "@/features/search/list-query";

/**
 * "Cliente · Empresa" sem repetir nome. Quem tem uma empresa só costuma cadastrá-la com o nome do
 * cliente, e a linha dizia "Loja Sol · Loja Sol". `title` é o que a linha já mostra em destaque.
 */
export function joinNames(names: (string | null | undefined)[], title = "") {
  const seen = new Set([foldSearchText(title)]);
  return names
    .filter((name): name is string => {
      const key = foldSearchText(name ?? "");
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(" · ");
}
