import { relationIssues } from "@/features/import/relations";
import { normalizeWorkbook, parseCsv } from "@/features/import/spreadsheet";

const header = "Tipo;Cliente;Serviço;Descrição;Vencimento;Receita própria;Status;Data de pagamento";
const noRecords = { clients: [], entities: [], services: [] };

describe("avisos da importação apontam a linha da planilha", () => {
  it("acusa cliente inexistente na linha em que ele aparece, não na posição da lista", () => {
    const normalized = normalizeWorkbook(
      parseCsv(
        [
          header,
          "cliente;Acme;;;;;;",
          "cobrança;Acme;;Mensalidade;06/09/2026;100;pendente;",
          "cobrança;Fantasma;;Mensalidade;06/09/2026;100;pendente;",
        ].join("\n"),
      ),
    );
    expect(relationIssues(normalized, noRecords, "2026-12-05")).toEqual([
      expect.objectContaining({ field: "Cliente", row: 4, sheet: "CSV" }),
    ]);
  });

  it("acusa pagamento no futuro e serviço desconhecido na linha certa", () => {
    const normalized = normalizeWorkbook(
      parseCsv(
        [
          header,
          "cliente;Acme;;;;;;",
          "cobrança;Acme;;Avulsa;06/09/2026;100;pago;10/09/2026",
          "cobrança;Acme;;Adiantada;06/12/2026;100;pago;20/12/2026",
          "cobrança;Acme;Inexistente;Mensal;06/09/2026;100;pendente;",
        ].join("\n"),
      ),
    );
    const issues = relationIssues(normalized, noRecords, "2026-12-05");
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "Data de pagamento", row: 4 }),
        expect.objectContaining({ field: "Serviço", row: 5 }),
      ]),
    );
    expect(issues).toHaveLength(2);
  });

  it("conta a linha em branco do CSV como o Excel conta", () => {
    const normalized = normalizeWorkbook(
      parseCsv(
        [
          header,
          "cliente;Acme;;;;;;",
          ";;;;;;;",
          "",
          "cobrança;Fantasma;;Mensal;06/09/2026;100;;",
          "",
        ].join("\n"),
      ),
    );
    expect(relationIssues(normalized, noRecords, "2026-12-05")).toEqual([
      expect.objectContaining({ field: "Cliente", row: 5 }),
    ]);
  });

  it("marca o cliente duplicado na linha da repetição", () => {
    const normalized = normalizeWorkbook(
      parseCsv(
        [
          header,
          "cliente;Acme;;;;;;",
          "cobrança;Acme;;Mensal;06/09/2026;100;;",
          "cliente;acme;;;;;;",
        ].join("\n"),
      ),
    );
    expect(normalized.issues).toEqual([
      expect.objectContaining({
        message: expect.stringMatching(/duplicado/),
        row: 4,
        sheet: "CSV",
      }),
    ]);
  });

  it("aceita cliente e serviço que já existem no workspace", () => {
    const normalized = normalizeWorkbook(
      parseCsv([header, "cobrança;Acme;Gestão;Mensal;06/09/2026;100;;"].join("\n")),
    );
    expect(
      relationIssues(
        normalized,
        {
          clients: [{ id: "c1", name: "Acme" }],
          entities: [],
          services: [{ client_entity_id: null, client_id: "c1", name: "Gestão" }],
        },
        "2026-12-05",
      ),
    ).toEqual([]);
  });
});

describe("a prévia não aprova o que a gravação recusa", () => {
  it("descarta data de pagamento fora do status Pago, com aviso", () => {
    const result = normalizeWorkbook(
      parseCsv([header, "cobrança;Acme;;Mensal;06/09/2026;100;pendente;10/09/2026"].join("\n")),
    );
    expect(result.payload.charges[0]).toMatchObject({ paidAt: "", status: "pending" });
    expect(result.issues).toEqual([
      expect.objectContaining({ field: "Data de pagamento", level: "warning", row: 2 }),
    ]);
  });

  it("avisa status desconhecido e recusa despesa cancelada", () => {
    const result = normalizeWorkbook(
      parseCsv(
        [
          "Tipo;Cliente;Descrição;Vencimento;Valor;Status",
          "despesa;;Software;06/09/2026;100;Recebido",
          "despesa;;Hospedagem;06/09/2026;50;Cancelada",
        ].join("\n"),
      ),
    );
    expect(result.issues).toEqual([
      expect.objectContaining({ field: "Status", level: "warning", row: 2 }),
      expect.objectContaining({ field: "Status", level: "error", row: 3 }),
    ]);
  });

  it("acusa Empresa/Marca que não existe ativa no cliente", () => {
    const normalized = normalizeWorkbook(
      parseCsv(
        [
          "Tipo;Cliente;Empresa/Marca;Descrição;Vencimento;Receita própria",
          "cobrança;Acme;Loja Norte;Mensal;06/09/2026;100",
          "cobrança;Acme;Loja Sul;Mensal;06/09/2026;100",
        ].join("\n"),
      ),
    );
    const issues = relationIssues(
      normalized,
      {
        clients: [{ id: "c1", name: "Acme" }],
        entities: [{ client_id: "c1", display_name: "Loja Norte", id: "e1" }],
        services: [],
      },
      "2026-12-05",
    );
    expect(issues).toEqual([expect.objectContaining({ field: "Empresa/Marca", row: 3 })]);
  });

  it("não confunde nomes que só diferem no acento, como o banco", () => {
    const normalized = normalizeWorkbook(
      parseCsv([header, "cobrança;Jose;;Mensal;06/09/2026;100;;"].join("\n")),
    );
    expect(
      relationIssues(
        normalized,
        { clients: [{ id: "c1", name: "José" }], entities: [], services: [] },
        "2026-12-05",
      ),
    ).toEqual([expect.objectContaining({ field: "Cliente", row: 2 })]);
  });
});

describe("sinal dos valores na importação", () => {
  it("recusa receita negativa em cobrança e serviço em vez de inverter o sinal", () => {
    const result = normalizeWorkbook(
      parseCsv(
        [
          "Tipo;Cliente;Serviço;Descrição;Vencimento;Data inicial;Receita própria;Verba de mídia",
          "cobrança;Acme;;Estorno;06/09/2026;;-150,00;",
          "serviço;Acme;Gestão;;;01/09/2026;R$ -80;",
          "cobrança;Acme;;Mensal;06/09/2026;;150,00;-10",
        ].join("\n"),
      ),
    );
    expect(
      result.issues.filter(({ message }) => /negativo/.test(message)).map(({ row }) => row),
    ).toEqual([2, 3, 4]);
    expect(result.issues.every(({ level }) => level === "error")).toBe(true);
  });

  it("aceita despesa com sinal de menos, mas avisa que leu como saída", () => {
    const result = normalizeWorkbook(
      parseCsv(
        [
          "Tipo;Cliente;Descrição;Vencimento;Categoria;Valor",
          "despesa;;Software;06/09/2026;software;-120,50",
        ].join("\n"),
      ),
    );
    expect(result.payload.expenses[0]).toMatchObject({ amount: "120.50" });
    expect(result.issues).toEqual([
      expect.objectContaining({ field: "Valor", level: "warning", row: 2 }),
    ]);
  });
});
