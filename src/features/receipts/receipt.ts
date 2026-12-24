import { formatTaxId } from "@/features/clients/fiscal";
import { isoDateOfInstant } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";

type Issuer = {
  address_city: string | null;
  address_district: string | null;
  address_line1: string | null;
  address_line2: string | null;
  address_region: string | null;
  legal_name: string | null;
  postal_code: string | null;
  tax_id: string | null;
  trade_name: string | null;
};

type Party = { name: string; taxId: string | null };

export type ReceiptCharge = {
  client_entities: {
    display_name: string;
    legal_name: string | null;
    tax_id: string | null;
  } | null;
  clients: { name: string; tax_id: string | null } | null;
  description: string;
  gross_total: number | string | null;
  id: string;
  paid_at: string | null;
  payment_method: string | null;
  status: string;
};

export type Receipt = {
  amountCents: number;
  description: string;
  issuer: Party & { address: string | null };
  /** Curto e estável: a segunda via sai com o mesmo número. */
  number: string;
  paidOn: string;
  payer: Party;
  paymentMethod: string | null;
};

function taxId(value: string | null | undefined) {
  return value ? formatTaxId(value) : null;
}

function party(name: string, document: string | null | undefined): Party {
  return { name, taxId: taxId(document) };
}

export function issuerAddress(issuer: Issuer) {
  const city = [issuer.address_city, issuer.address_region].filter(Boolean).join("/");
  return (
    [issuer.address_line1, issuer.address_line2, issuer.address_district, city, issuer.postal_code]
      .filter(Boolean)
      .join(", ") || null
  );
}

/**
 * Recibo só existe para dinheiro recebido: cobrança pendente, cancelada ou de cortesia não gera
 * documento. Quando a cobrança é de uma empresa/marca com documento próprio, ela é a pagadora.
 */
export function buildReceipt(
  charge: ReceiptCharge,
  issuer: Issuer | null,
  workspaceName: string,
  timeZone: string,
): Receipt | null {
  const amountCents = persistedToCents(charge.gross_total) ?? 0;
  if (charge.status !== "paid" || !charge.paid_at || amountCents <= 0) return null;
  const entity = charge.client_entities;
  const payer = entity?.tax_id
    ? party(entity.legal_name ?? entity.display_name, entity.tax_id)
    : party(charge.clients?.name ?? "Cliente", charge.clients?.tax_id);
  return {
    amountCents,
    description: charge.description,
    issuer: {
      ...party(issuer?.legal_name ?? issuer?.trade_name ?? workspaceName, issuer?.tax_id),
      address: issuer ? issuerAddress(issuer) : null,
    },
    number: charge.id.slice(-8).toUpperCase(),
    paidOn: isoDateOfInstant(charge.paid_at, timeZone),
    payer,
    paymentMethod: charge.payment_method,
  };
}
