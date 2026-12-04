import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

import { ClientForm } from "@/app/clientes/client-form";
import {
  formatClientAddress,
  formatTaxId,
  isValidTaxId,
  normalizePostalCode,
  normalizeTaxId,
  readClientAddress,
} from "@/features/clients/fiscal";
import { parseClientForm } from "@/features/clients/schemas";
import type { ActionState } from "@/lib/forms/action-state";

// Documentos fictícios com dígitos verificadores válidos.
const cnpj = "11222333000181";
const cpf = "52998224725";

function clientForm(overrides: Record<string, string> = {}) {
  const formData = new FormData();
  Object.entries({ name: "Cliente Fiscal", status: "active", ...overrides }).forEach(
    ([key, value]) => formData.set(key, value),
  );
  return formData;
}

function rejectedFields(formData: FormData) {
  const parsed = parseClientForm(formData);
  return parsed.success ? [] : parsed.error.issues.map((issue) => String(issue.path[0]));
}

describe("documento fiscal do cliente", () => {
  it("aceita CPF e CNPJ com dígitos verificadores corretos", () => {
    expect(isValidTaxId(cnpj)).toBe(true);
    expect(isValidTaxId(cpf)).toBe(true);
  });

  it("recusa dígito verificador errado, tamanho errado e sequência repetida", () => {
    expect(isValidTaxId("11222333000182")).toBe(false);
    expect(isValidTaxId("52998224726")).toBe(false);
    expect(isValidTaxId("1122233300018")).toBe(false);
    expect(isValidTaxId("00000000000")).toBe(false);
    expect(isValidTaxId("11111111111111")).toBe(false);
  });

  it("tira só a pontuação, sem transformar letra em outro número", () => {
    expect(normalizeTaxId(" 11.222.333/0001-81 ")).toBe(cnpj);
    // Remover tudo que não é dígito faria "1A" virar "1", outro documento.
    expect(normalizeTaxId("11.A22.333/0001-81")).toBe("11A22333000181");
    expect(isValidTaxId(normalizeTaxId("11.A22.333/0001-81"))).toBe(false);
  });

  it("formata para exibição", () => {
    expect(formatTaxId(cnpj)).toBe("11.222.333/0001-81");
    expect(formatTaxId(cpf)).toBe("529.982.247-25");
  });
});

describe("endereço do cliente", () => {
  it("normaliza o CEP e recusa o que não tem 8 dígitos", () => {
    expect(normalizePostalCode("01310100")).toBe("01310-100");
    expect(normalizePostalCode("01310-100")).toBe("01310-100");
    expect(normalizePostalCode("0131-100")).toBeNull();
  });

  it("lê só chaves conhecidas com texto", () => {
    expect(readClientAddress({ city: " Recife ", line1: "", other: "x", region: 1 })).toEqual({
      city: "Recife",
    });
    expect(readClientAddress(null)).toEqual({});
    expect(readClientAddress(["Recife"])).toEqual({});
  });

  it("monta o endereço em duas linhas", () => {
    expect(
      formatClientAddress({
        city: "Recife",
        district: "Boa Viagem",
        line1: "Av. Exemplo, 100",
        line2: "Sala 2",
        postal_code: "51020-000",
        region: "PE",
      }),
    ).toEqual(["Av. Exemplo, 100, Sala 2", "Boa Viagem · Recife/PE · 51020-000"]);
  });
});

describe("cadastro com dados fiscais", () => {
  it("grava documento, responsável e endereço no formato do banco", () => {
    const parsed = parseClientForm(
      clientForm({
        addressCity: "Recife",
        addressDistrict: "",
        addressLine1: " Av. Exemplo, 100 ",
        addressPostalCode: "51020000",
        addressRegion: "pe",
        responsibleName: " Maria Teste ",
        taxId: "11.222.333/0001-81",
      }),
    );
    expect(parsed.success && parsed.data).toMatchObject({
      address_json: {
        city: "Recife",
        line1: "Av. Exemplo, 100",
        postal_code: "51020-000",
        region: "PE",
      },
      kind: "company",
      responsible_name: "Maria Teste",
      tax_id: cnpj,
    });
  });

  it("CPF marca o cliente como pessoa física", () => {
    const parsed = parseClientForm(clientForm({ taxId: "529.982.247-25" }));
    expect(parsed.success && parsed.data.kind).toBe("person");
  });

  it("endereço em branco fica nulo, não objeto vazio", () => {
    const parsed = parseClientForm(clientForm({ addressCity: "  ", addressLine1: "" }));
    expect(parsed.success && parsed.data.address_json).toBeNull();
  });

  it("aponta o campo inválido em vez de gravar errado", () => {
    expect(rejectedFields(clientForm({ taxId: "11222333000182" }))).toContain("taxId");
    expect(rejectedFields(clientForm({ addressPostalCode: "123" }))).toContain("addressPostalCode");
    expect(rejectedFields(clientForm({ addressRegion: "XX" }))).toContain("addressRegion");
    expect(rejectedFields(clientForm({ responsibleName: "M" }))).toContain("responsibleName");
    expect(rejectedFields(clientForm({ addressCity: "a".repeat(161) }))).toContain("addressCity");
  });
});

describe("formulário do cliente", () => {
  const action = vi.fn<(state: ActionState, data: FormData) => Promise<ActionState>>();

  it("abre o endereço salvo e mostra o documento formatado na edição", () => {
    render(
      <ClientForm
        action={action}
        cancelHref="/clientes"
        clientId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        submitLabel="Salvar cliente"
        values={{
          address: { city: "Recife", region: "PE" },
          companyName: null,
          details: null,
          email: null,
          links: [],
          name: "Cliente Fiscal",
          notes: null,
          phone: null,
          responsibleName: "Maria Teste",
          status: "active",
          taxId: cnpj,
          website: null,
        }}
      />,
    );
    expect(screen.getByLabelText(/CPF ou CNPJ/)).toHaveValue("11.222.333/0001-81");
    expect(screen.getByLabelText(/Responsável/)).toHaveValue("Maria Teste");
    expect(screen.getByLabelText(/Cidade/)).toBeVisible();
    expect(screen.getByLabelText(/^UF/)).toHaveValue("PE");
  });

  it("avisa o CPF/CNPJ inválido no campo antes de enviar", async () => {
    const user = userEvent.setup();
    action.mockReset();
    render(<ClientForm action={action} cancelHref="/clientes" submitLabel="Criar cliente" />);
    await user.type(screen.getByLabelText(/^Nome/), "Cliente Fiscal");
    await user.type(screen.getByLabelText(/CPF ou CNPJ/), "11222333000182");
    await user.click(screen.getByRole("button", { name: "Criar cliente" }));
    expect(await screen.findByText(/CPF ou CNPJ inválido/)).toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });
});
