import { describe, expect, it } from "vitest";

import {
  appendIdInFilter,
  digitSearchParts,
  foldSearchText,
  foldedSearchPattern,
  maximumIdsInFilter,
  escapeIlikePattern,
  idsMatchingText,
  isPageBeyondEnd,
  textSearchOrFilter,
  textSearchParts,
  uuidParameter,
} from "@/features/search/list-query";

describe("list search helpers", () => {
  it("escapa metacaracteres do ILIKE", () => {
    expect(escapeIlikePattern("100%_a\\b")).toBe("100\\%\\_a\\\\b");
  });

  it("monta filtro or textual", () => {
    expect(textSearchOrFilter(["domain", "notes"], "Acme")).toBe(
      'domain.ilike."%Acme%",notes.ilike."%Acme%"',
    );
  });

  it("protege vírgula, parênteses, aspas e barra do termo buscado", () => {
    expect(textSearchParts(["name"], "Silva, João (61)")).toEqual([
      'name.ilike."%Silva, João (61)%"',
    ]);
    expect(textSearchParts(["name"], 'a"b')).toEqual(['name.ilike."%a\\"b%"']);
    expect(textSearchParts(["name"], "100%")).toEqual(['name.ilike."%100\\\\%%"']);
  });

  it("ignora identificador de URL que não é UUID", () => {
    expect(uuidParameter("abc")).toBeNull();
    expect(uuidParameter(undefined)).toBeNull();
    const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    expect(uuidParameter(id)).toBe(id);
  });

  it("separa página além do fim dos demais erros", () => {
    expect(isPageBeyondEnd({ code: "PGRST103" })).toBe(true);
    expect(isPageBeyondEnd({ code: "PGRST100" })).toBe(false);
    expect(isPageBeyondEnd(null)).toBe(false);
  });

  it("anexa ids relacionados sem poluir quando vazio", () => {
    const parts = ["domain.ilike.%x%"];
    appendIdInFilter(parts, "client_id", []);
    expect(parts).toEqual(["domain.ilike.%x%"]);
    expect(appendIdInFilter(parts, "client_id", ["a", "b"])).toBe(false);
    expect(parts).toContain("client_id.in.(a,b)");
  });

  it("limita os ids na URL e avisa que cortou", () => {
    const parts: string[] = [];
    const ids = Array.from({ length: maximumIdsInFilter + 5 }, (_, index) => `id-${index}`);
    expect(appendIdInFilter(parts, "client_id", ids)).toBe(true);
    expect(parts[0]?.split(",")).toHaveLength(maximumIdsInFilter);
  });

  it("localiza ids por campos visíveis", () => {
    const ids = idsMatchingText(
      [
        { id: "1", name: "Richard", trade_name: null },
        { id: "2", name: "Maria", trade_name: "DX" },
      ],
      "dx",
      ["name", "trade_name"],
    );
    expect(ids).toEqual(["2"]);
  });
});

describe("busca por documento e telefone sem pontuação", () => {
  const matches = (query: string, value: string) =>
    digitSearchParts(["phone"], query).some((part) => {
      const pattern = part.replace(/^phone\.ilike\./, "");
      return new RegExp(`^${pattern.replace(/%/g, ".*")}$`).test(value);
    });

  it("acha CNPJ e telefone gravados com outra pontuação", () => {
    expect(matches("37.995.386", "37995386000195")).toBe(true);
    expect(matches("996152708", "(37) 99615-2708")).toBe(true);
    expect(matches("(37) 99615-2708", "37996152708")).toBe(true);
  });

  it("não vira busca solta com poucos dígitos ou com letras", () => {
    expect(digitSearchParts(["phone"], "2708")).toEqual([]);
    expect(digitSearchParts(["phone"], "Rua 123456")).toEqual([]);
    expect(digitSearchParts(["phone"], "Sérgio")).toEqual([]);
  });
});

describe("busca sem acentos", () => {
  it("dobra o termo como o banco grava search_text", () => {
    expect(foldSearchText("  Sérgio ÁVILA ")).toBe("sergio avila");
    expect(foldedSearchPattern("São_João%")).toBe(String.raw`%sao\_joao\%%`);
  });
});
