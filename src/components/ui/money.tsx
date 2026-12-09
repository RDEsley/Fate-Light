import { formatCurrency } from "@/features/mvp/format";

/**
 * Valor em dinheiro exibido na tela. A marcação `data-financial-value` faz o valor sumir quando
 * o usuário esconde os valores (botão do olho no topo); datas e quantidades ficam fora dela.
 */
export function Money({ value }: { value: number | string | null }) {
  return <span data-financial-value="">{formatCurrency(value)}</span>;
}
