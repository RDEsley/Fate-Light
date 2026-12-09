import { describe, expect, it } from "vitest";

import {
  domainExpiry,
  parseDomainState,
  parseRenewalYears,
  relativeDays,
} from "@/features/domains/domain-status";
import { parseRdapRegistration } from "@/features/domains/rdap";
import { domainCsvRow, domainExportRow } from "@/features/export/domain-export";
import { domainSchema } from "@/features/mvp/schemas";

const today = "2026-12-09";

describe("situação do domínio", () => {
  it("diz quanto falta ou quanto passou", () => {
    expect(relativeDays("2026-12-09", today)).toBe("hoje");
    expect(relativeDays("2026-12-10", today)).toBe("amanhã");
    expect(relativeDays("2026-12-08", today)).toBe("ontem");
    expect(relativeDays("2026-12-21", today)).toBe("em 12 dias");
    expect(relativeDays("2026-12-06", today)).toBe("há 3 dias");
  });

  it("pede confirmação, e não socorro, quando a renovação é automática", () => {
    expect(domainExpiry("2026-12-01", today, false)).toMatchObject({
      label: "Vencido",
      tone: "danger",
    });
    expect(domainExpiry("2026-12-01", today, true)).toMatchObject({
      label: "Confirmar renovação",
      tone: "warning",
    });
    // Antes do vencimento a renovação automática não muda nada: o prazo continua à vista.
    expect(domainExpiry("2026-12-12", today, true).label).toBe("Vence em até 7 dias");
  });

  it("aceita só os anos oferecidos e os filtros conhecidos", () => {
    expect(parseRenewalYears(null)).toBe(1);
    expect(parseRenewalYears("3")).toBe(3);
    expect(parseRenewalYears("4")).toBeNull();
    expect(parseRenewalYears("-1")).toBeNull();
    expect(parseDomainState("overdue")).toBe("overdue");
    expect(parseDomainState("qualquer")).toBe("all");
  });
});

describe("cadastro de domínio", () => {
  const base = {
    autoRenew: false,
    clientEntityId: "",
    cost: "",
    expiresOn: "2027-01-10",
    notes: "",
    paymentResponsibility: "Empresa",
    registrar: "",
  };

  it("aceita domínio da própria empresa, sem cliente", () => {
    const parsed = domainSchema.parse({ ...base, clientId: "", domain: "minhaempresa.com.br" });
    expect(parsed.clientId).toBe("");
  });

  it("guarda só o domínio quando colam o endereço do site", () => {
    const parsed = domainSchema.parse({
      ...base,
      clientId: null,
      domain: "https://www.Exemplo.com.br/contato",
    });
    expect(parsed.domain).toBe("exemplo.com.br");
  });
});

describe("RDAP", () => {
  it("lê a expiração e o registrador", () => {
    expect(
      parseRdapRegistration({
        entities: [
          { roles: ["registrant"], vcardArray: ["vcard", [["fn", {}, "text", "Titular"]]] },
          {
            roles: ["registrar"],
            vcardArray: [
              "vcard",
              [
                ["version", {}, "text", "4.0"],
                ["fn", {}, "text", "Registrador X"],
              ],
            ],
          },
        ],
        events: [
          { eventAction: "registration", eventDate: "2020-05-10T12:00:00Z" },
          { eventAction: "expiration", eventDate: "2027-05-10T12:00:00Z" },
        ],
      }),
    ).toEqual({ expiresOn: "2027-05-10", registrar: "Registrador X" });
  });

  it("devolve vazio para resposta sem os dados ou malformada", () => {
    expect(parseRdapRegistration({ events: [{ eventAction: "expiration" }] })).toEqual({
      expiresOn: null,
      registrar: null,
    });
    expect(parseRdapRegistration("<html>")).toEqual({ expiresOn: null, registrar: null });
    expect(
      parseRdapRegistration({ events: [{ eventAction: "expiration", eventDate: "amanhã" }] }),
    ).toEqual({ expiresOn: null, registrar: null });
  });
});

describe("exportação de domínios", () => {
  const source = {
    auto_renew: true,
    client_entities: null,
    client_id: null,
    clients: null,
    cost: "69.90",
    domain: "minhaempresa.com.br",
    expires_on: "2026-12-01",
    notes: null,
    payment_responsibility: "Empresa",
    registrar: "registro.br",
    status: "active",
  };

  it("mostra a situação da lista e o domínio da empresa", () => {
    const row = domainExportRow(source, today);
    expect(row[1]).toEqual({ iso: "2026-12-01", kind: "date" });
    expect(row[2]).toEqual({ kind: "text", value: "Confirmar renovação" });
    expect(row[3]).toEqual({ kind: "text", value: "Domínio da empresa" });
    expect(row[8]).toEqual({ cents: 6990, kind: "money" });
  });

  it("escreve o CSV com data e valor no formato brasileiro", () => {
    const row = domainCsvRow({ ...source, status: "cancelled" }, today);
    expect(row[1]).toBe("01/12/2026");
    expect(row[2]).toBe("Cancelado");
    expect(row[8]).toBe("69,90");
  });
});
