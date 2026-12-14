import type { AttentionItem } from "./attention";

export type AttentionBreakdown = { late: number; other: number; upcoming: number };

type AttentionSnapshot = {
  items: Pick<AttentionItem, "amount" | "date" | "source" | "undated">[];
  reminders: number;
  total: number;
};

/** Ciclo de R$ 0: aparece em Alertas para ser confirmado, mas não é dívida atrasada. */
function isCourtesyCharge(item: AttentionSnapshot["items"][number]) {
  return item.source === "charge" && Number(item.amount ?? 0) === 0;
}

/**
 * Divide o total de Alertas em atrasados, a vencer e o resto (lembretes, reajustes, ciclos
 * a confirmar e cobranças sem data prevista). Sai da mesma lista da tela Alertas, então as três partes sempre somam o total
 * que o painel mostra; antes o painel usava janelas próprias e podia passar do total.
 *
 * A lista traz até 50 registros por tipo, os mais antigos primeiro. Quando um tipo passa
 * disso, o excedente é o que vence mais tarde e entra em "a vencer".
 */
export function attentionBreakdown(snapshot: AttentionSnapshot, today: string) {
  let late = 0;
  let courtesy = 0;
  for (const item of snapshot.items) {
    if (item.source === "manual" || item.source === "adjustment" || item.source === "report") {
      continue;
    }
    // Sem data prevista não atrasa nem vence: conta como "outro aviso".
    if (item.undated || isCourtesyCharge(item)) courtesy += 1;
    else if (item.date < today) late += 1;
  }
  const other = snapshot.reminders + courtesy;
  return { late, other, upcoming: Math.max(0, snapshot.total - late - other) };
}

function plural(count: number, singular: string, pluralForm: string) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** "2 atrasados, 3 a vencer e 1 outro aviso", sem as partes zeradas. */
export function describeAttentionBreakdown({ late, other, upcoming }: AttentionBreakdown) {
  const parts = [
    late ? plural(late, "atrasado", "atrasados") : null,
    upcoming ? `${upcoming} a vencer` : null,
    other ? plural(other, "outro aviso", "outros avisos") : null,
  ].filter((part): part is string => Boolean(part));
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}`;
}
