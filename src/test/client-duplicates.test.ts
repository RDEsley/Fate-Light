import { describeDuplicates } from "@/features/clients/duplicates";

const record = (overrides: Partial<Parameters<typeof describeDuplicates>[1][number]>) => ({
  clientId: "c1",
  email: null,
  label: "Sérgio Lima",
  names: ["Sérgio Lima"],
  phone: null,
  taxId: null,
  website: null,
  ...overrides,
});

describe("aviso de cadastro duplicado", () => {
  it("ignora acentos, pontuação e www ao comparar", () => {
    const matches = describeDuplicates(
      {
        email: "Contato@Lima.example",
        names: ["sergio lima"],
        phone: "+55 (37) 99615-2708",
        taxId: "37.995.386/0001-10",
        website: "https://lima.example/contato",
      },
      [
        record({
          email: "contato@lima.example",
          phone: "37996152708",
          taxId: "37995386000110",
          website: "www.lima.example",
        }),
      ],
    );
    expect(matches).toEqual([
      {
        clientId: "c1",
        label: "Sérgio Lima",
        reasons: ["mesmo nome", "mesmo e-mail", "mesmo telefone", "mesmo site", "mesmo CPF/CNPJ"],
      },
    ]);
  });

  it("junta cliente e empresa do mesmo cadastro em um só aviso", () => {
    const matches = describeDuplicates({ names: ["Padaria Sol"], phone: "3133334444" }, [
      record({ label: "Padaria Sol", names: ["Padaria Sol"] }),
      record({
        label: "Padaria Sol (empresa de Sérgio)",
        names: ["Outra"],
        phone: "(31) 3333-4444",
      }),
    ]);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.reasons).toEqual(["mesmo nome", "mesmo telefone"]);
  });

  it("não acusa nada quando só o nome é parecido, não igual", () => {
    expect(describeDuplicates({ names: ["Sérgio"] }, [record({})])).toEqual([]);
  });
});
