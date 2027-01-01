import { isoDateOfInstant } from "@/features/mvp/format";

export type ActivityTone = "brand" | "negative" | "neutral" | "positive";

/** Cor do evento pela ação gravada ("charge.paid"): o ícone continua dizendo o tipo. */
export function activityTone(action: string): ActivityTone {
  const verb = action.split(".").at(-1) ?? "";
  if (verb === "paid" || verb === "auto_paid") return "positive";
  if (["cancelled", "deleted", "ended"].includes(verb)) return "negative";
  return verb === "created" ? "brand" : "neutral";
}

type ActivityRef = { client_id: string | null; entity_id: string; entity_type: string };

/** Onde abrir o registro do evento; nulo quando ele não existe mais ou não tem tela própria. */
export function activityHref(event: ActivityRef, existing: ReadonlySet<string>) {
  if (!existing.has(event.entity_id)) return null;
  if (event.entity_type === "charge") return `/cobrancas?focus=${event.entity_id}`;
  if (event.entity_type === "expense") return `/despesas?focus=${event.entity_id}`;
  if (event.entity_type === "domain") return `/dominios?focus=${event.entity_id}`;
  if (event.entity_type === "product") return `/produtos/${event.entity_id}`;
  if (event.entity_type === "client_service" && event.client_id)
    return `/clientes/${event.client_id}?focus=service-${event.entity_id}#servicos`;
  return null;
}

/** Junta eventos já ordenados por dia, no fuso da empresa. */
export function groupActivityByDay<T extends { occurred_at: string }>(
  events: T[],
  timeZone: string,
) {
  const days: { date: string; events: T[] }[] = [];
  for (const event of events) {
    const date = isoDateOfInstant(event.occurred_at, timeZone);
    const last = days.at(-1);
    if (last?.date === date) last.events.push(event);
    else days.push({ date, events: [event] });
  }
  return days;
}
