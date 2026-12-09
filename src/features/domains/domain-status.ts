import { addDays, daysBetween, expiryLabel } from "@/features/mvp/format";

/** Filtros da lista de domínios, na ordem dos botões. */
export const domainStateFilters = [
  ["all", "Todos"],
  ["expiring", "Vencendo"],
  ["overdue", "Vencidos"],
  ["active", "Ativos"],
  ["cancelled", "Cancelados"],
] as const;

export type DomainState = (typeof domainStateFilters)[number][0];

export function parseDomainState(value: string | null | undefined): DomainState {
  return domainStateFilters.some(([state]) => state === value) ? (value as DomainState) : "all";
}

/** Janela do filtro "Vencem em 30 dias" e do card do resumo: os dois contam a mesma coisa. */
export const domainExpiringWindowDays = 30;

export function domainExpiringLimit(today: string) {
  return addDays(today, domainExpiringWindowDays);
}

/** Anos oferecidos ao registrar uma renovação: os registradores vendem de 1 a 10 anos. */
export const domainRenewalYears = [1, 2, 3, 5] as const;

export function parseRenewalYears(value: FormDataEntryValue | null) {
  const years = Number(value ?? 1);
  return (domainRenewalYears as readonly number[]).includes(years) ? years : null;
}

export type DomainExpiry = {
  label: string;
  /** Quanto falta (ou passou), em palavras: "em 12 dias", "há 3 dias", "hoje". */
  note: string;
  tone: "attention" | "danger" | "ok" | "warning";
};

/** "em 12 dias", "amanhã", "hoje", "ontem", "há 3 dias". */
export function relativeDays(date: string, today: string) {
  const days = daysBetween(today, date);
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  if (days === -1) return "ontem";
  return days > 0 ? `em ${days} dias` : `há ${-days} dias`;
}

/**
 * Situação do domínio para a lista. Com renovação automática, a data vencida quase sempre quer
 * dizer que o registrador já renovou e o sistema só não sabe: o pedido é confirmar a nova data,
 * não correr para salvar o domínio, então o tom é de atenção, não de perigo.
 */
export function domainExpiry(expiresOn: string, today: string, autoRenew: boolean): DomainExpiry {
  const base = expiryLabel(expiresOn, today);
  const note = relativeDays(expiresOn, today);
  if (autoRenew && expiresOn < today) {
    return { label: "Confirmar renovação", note, tone: "warning" };
  }
  return { label: base.label, note, tone: base.tone };
}
