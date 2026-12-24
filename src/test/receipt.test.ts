import { describe, expect, it } from "vitest";

import { buildReceipt, type ReceiptCharge } from "@/features/receipts/receipt";

const issuer = {
  address_city: "São Paulo",
  address_district: "Centro",
  address_line1: "Rua das Flores, 100",
  address_line2: null,
  address_region: "SP",
  legal_name: "Estúdio Exemplo LTDA",
  postal_code: "01000-000",
  tax_id: "11222333000181",
  trade_name: "Estúdio Exemplo",
};

const charge: ReceiptCharge = {
  client_entities: null,
  clients: { name: "Padaria Exemplo", tax_id: "52998224725" },
  description: "Gestão mensal",
  gross_total: "1250.10",
  id: "00000000-0000-4000-8000-0000abcdef12",
  // 22h de 09/12 em São Paulo: no UTC já é dia 10.
  paid_at: "2026-12-10T01:00:00.000Z",
  payment_method: "Pix",
  status: "paid",
};

const build = (changes: Partial<ReceiptCharge> = {}, from: typeof issuer | null = issuer) =>
  buildReceipt({ ...charge, ...changes }, from, "Meu workspace", "America/Sao_Paulo");

describe("recibo de cobrança paga", () => {
  it("traz o total pago, o dia no fuso da empresa e os dados das duas partes", () => {
    expect(build()).toEqual({
      amountCents: 125010,
      description: "Gestão mensal",
      issuer: {
        address: "Rua das Flores, 100, Centro, São Paulo/SP, 01000-000",
        name: "Estúdio Exemplo LTDA",
        taxId: "11.222.333/0001-81",
      },
      number: "ABCDEF12",
      paidOn: "2026-12-09",
      payer: { name: "Padaria Exemplo", taxId: "529.982.247-25" },
      paymentMethod: "Pix",
    });
  });

  it("não existe para cobrança em aberto, cancelada ou de cortesia", () => {
    expect(build({ paid_at: null, status: "pending" })).toBeNull();
    expect(build({ status: "cancelled" })).toBeNull();
    expect(build({ gross_total: 0 })).toBeNull();
  });

  it("usa a empresa/marca como pagadora só quando ela tem documento próprio", () => {
    const entity = { display_name: "Loja Centro", legal_name: null, tax_id: null };
    expect(build({ client_entities: entity })?.payer.name).toBe("Padaria Exemplo");
    expect(
      build({ client_entities: { ...entity, legal_name: "Loja LTDA", tax_id: "11222333000181" } })
        ?.payer,
    ).toEqual({ name: "Loja LTDA", taxId: "11.222.333/0001-81" });
  });

  it("sem dados fiscais, identifica quem recebe pelo nome do workspace", () => {
    expect(build({}, null)?.issuer).toEqual({ address: null, name: "Meu workspace", taxId: null });
  });
});
