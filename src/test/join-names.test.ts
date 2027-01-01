import { joinNames } from "@/lib/text/join-names";

describe("nomes na linha", () => {
  it("não repete a empresa com o mesmo nome do cliente", () => {
    expect(joinNames(["Loja Sol", "loja sol"])).toBe("Loja Sol");
    expect(joinNames(["Clínica Bem Viver", "Clinica Bem Viver"])).toBe("Clínica Bem Viver");
    expect(joinNames(["Clínica Bem Viver", "Unidade Centro"])).toBe(
      "Clínica Bem Viver · Unidade Centro",
    );
  });

  it("ignora vazios e o que o título já diz", () => {
    expect(joinNames(["Hospedagem", null, undefined, "", "Loja Sol"], "Hospedagem")).toBe(
      "Loja Sol",
    );
    expect(joinNames([null])).toBe("");
  });
});
