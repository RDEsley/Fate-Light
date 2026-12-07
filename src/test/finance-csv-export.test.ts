import { csvCell, csvDocument, csvMoney } from "@/features/export/csv";
import {
  type ChargeCsvSource,
  type ExpenseCsvSource,
  chargeCsvHeaders,
  chargeCsvRow,
  expenseCsvHeaders,
  expenseCsvRow,
} from "@/features/export/finance-csv";
import { parseCsv } from "@/features/import/spreadsheet";

const charge: ChargeCsvSource = {
  additional_fee: "25.00",
  additional_fee_is_revenue: true,
  cancel_reason: null,
  cancelled_at: null,
  client_entities: { display_name: "Padaria do Bairro" },
  clients: { name: "Cliente Exemplo" },
  company_revenue: "500.10",
  delay_reason: null,
  description: "Mensalidade",
  due_date: "2026-12-01",
  fiscal_documents: [{ kind: "invoice" }],
  gross_total: "1525.10",
  media_budget: "1000.00",
  notes: null,
  paid_at: null,
  payment_method: null,
  status: "pending",
};

const expense: ExpenseCsvSource = {
  amount: "120.50",
  category: "software",
  client_entities: null,
  clients: null,
  description: "Ferramenta operacional",
  due_date: "2026-12-10",
  auto_pay: false,
  expense_scope: "company",
  reimbursed_by: null,
  expense_type: "fixed",
  fiscal_documents: [],
  notes: "Plano anual",
  paid_at: "2026-12-11T01:30:00Z",
  payment_method: "Pix",
  recurrence_frequency: "monthly",
  recurrence_group_id: "8f0c6c1e-4b1a-4c55-9d4e-1f2a3b4c5d6e",
  status: "paid",
};

describe("exportação CSV de Cobranças e Despesas", () => {
  it("escreve valores com vírgula, sem separador de milhar e com o sinal", () => {
    expect(csvMoney("1234.5")).toBe("1234,50");
    expect(csvMoney("0.07")).toBe("0,07");
    expect(csvMoney("-5.00")).toBe("-5,00");
    expect(csvMoney(null)).toBe("");
  });

  it("neutraliza fórmula de planilha em texto, mas não em valor negativo", () => {
    expect(csvCell('=HIPERLINK("x")')).toBe(`"'=HIPERLINK(""x"")"`);
    expect(csvCell("@SOMA(A1)")).toBe(`"'@SOMA(A1)"`);
    expect(csvCell("-5,00")).toBe('"-5,00"');
    expect(csvCell("Mensalidade")).toBe('"Mensalidade"');
  });

  it("abre no Excel em português: BOM, ponto e vírgula e CRLF", () => {
    const content = csvDocument(["Nome", "Valor"], [["João; Padaria", "10,00"]]);
    expect(content.startsWith("\uFEFF")).toBe(true);
    expect(content).toBe('\uFEFF"Nome";"Valor"\r\n"João; Padaria";"10,00"');
  });

  it("soma o adicional à receita própria só quando ele é receita", () => {
    const row = chargeCsvRow(charge, "America/Sao_Paulo", "2026-12-06");
    const column = (name: (typeof chargeCsvHeaders)[number]) => row[chargeCsvHeaders.indexOf(name)];
    expect(column("Receita própria")).toBe("525,10");
    expect(column("Total bruto")).toBe("1525,10");
    expect(column("Adicional é receita")).toBe("Sim");

    const repasse = chargeCsvRow(
      { ...charge, additional_fee_is_revenue: false },
      "America/Sao_Paulo",
      "2026-12-06",
    );
    expect(repasse[chargeCsvHeaders.indexOf("Receita própria")]).toBe("500,10");
    expect(repasse[chargeCsvHeaders.indexOf("Adicional é receita")]).toBe("Não");
  });

  it("marca pendente vencida e formata datas em DD/MM/AAAA", () => {
    const row = chargeCsvRow(charge, "America/Sao_Paulo", "2026-12-06");
    expect(row[chargeCsvHeaders.indexOf("Situação")]).toBe("Vencida");
    expect(row[chargeCsvHeaders.indexOf("Vencimento")]).toBe("01/12/2026");
    expect(row[chargeCsvHeaders.indexOf("Nota fiscal")]).toBe("Sim");
    expect(row[chargeCsvHeaders.indexOf("Comprovante")]).toBe("Não");

    const future = chargeCsvRow(charge, "America/Sao_Paulo", "2026-11-30");
    expect(future[chargeCsvHeaders.indexOf("Situação")]).toBe("Pendente");
  });

  it("data do pagamento é o dia no fuso do workspace, não em UTC", () => {
    // 01h30 UTC de 11/12 ainda é 10/12 em São Paulo.
    const row = expenseCsvRow(expense, "America/Sao_Paulo", "2026-12-12");
    expect(row[expenseCsvHeaders.indexOf("Pago em")]).toBe("10/12/2026");
    expect(row[expenseCsvHeaders.indexOf("Situação")]).toBe("Paga");
    expect(row[expenseCsvHeaders.indexOf("Tipo")]).toBe("Fixa");
    expect(row[expenseCsvHeaders.indexOf("Recorrência")]).toBe("Mensal");
    expect(row[expenseCsvHeaders.indexOf("Valor")]).toBe("120,50");
    expect(row[expenseCsvHeaders.indexOf("Cliente")]).toBe("");
  });

  it("o arquivo exportado volta pelo leitor de planilhas com as mesmas células", () => {
    const content = csvDocument(chargeCsvHeaders, [
      chargeCsvRow({ ...charge, notes: 'Pedido "urgente"; ligar antes' }, "UTC", "2026-12-06"),
    ]);
    const [sheet] = parseCsv(content);
    const [headers, row] = sheet?.data ?? [];
    expect(headers).toEqual([...chargeCsvHeaders]);
    expect(row?.[chargeCsvHeaders.indexOf("Observações")]).toBe('Pedido "urgente"; ligar antes');
    expect(row?.[chargeCsvHeaders.indexOf("Cliente")]).toBe("Cliente Exemplo");
  });
});
