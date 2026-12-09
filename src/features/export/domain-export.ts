import { domainExpiry } from "@/features/domains/domain-status";
import { persistedToCents } from "@/features/mvp/money";

import { csvValue } from "./finance-csv";
import type { SheetCell, SheetColumn } from "./xlsx";

export type DomainExportSource = {
  auto_renew: boolean;
  client_entities: { display_name: string } | null;
  client_id: string | null;
  clients: { name: string } | null;
  cost: number | string | null;
  domain: string;
  expires_on: string;
  notes: string | null;
  payment_responsibility: string;
  registrar: string | null;
  status: string;
};

/** Mesma ordem da lista: o domínio e o prazo primeiro, de quem é e quanto custa depois. */
export const domainExportColumns = [
  { header: "Domínio", width: 30 },
  { header: "Expira em", width: 12 },
  { header: "Situação", width: 20 },
  { header: "Cliente", width: 28 },
  { header: "Empresa", width: 22 },
  { header: "Quem paga", width: 22 },
  { header: "Registrador", width: 22 },
  { header: "Renovação", width: 12 },
  { header: "Custo anual", width: 14 },
  { header: "Observações", width: 40 },
] as const satisfies readonly SheetColumn[];

export const domainCsvHeaders = domainExportColumns.map((column) => column.header);

const text = (value: string | null | undefined): SheetCell => ({
  kind: "text",
  value: value ?? "",
});

export function domainExportRow(domain: DomainExportSource, today: string) {
  const situation =
    domain.status === "cancelled"
      ? "Cancelado"
      : domainExpiry(domain.expires_on, today, domain.auto_renew).label;
  return [
    text(domain.domain),
    { kind: "date", iso: domain.expires_on },
    text(situation),
    text(domain.client_id ? (domain.clients?.name ?? "") : "Domínio da empresa"),
    text(domain.client_entities?.display_name),
    text(domain.payment_responsibility),
    text(domain.registrar),
    text(domain.auto_renew ? "Automática" : "Manual"),
    { kind: "money", cents: persistedToCents(domain.cost) },
    text(domain.notes),
  ] satisfies SheetCell[];
}

export function domainCsvRow(domain: DomainExportSource, today: string) {
  return domainExportRow(domain, today).map(csvValue);
}
