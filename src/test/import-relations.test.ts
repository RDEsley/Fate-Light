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

