import { describe, expect, it } from "vitest";

import { isExampleText, toStateCode, workspaceFieldErrors } from "@/features/workspace/address";

const errorsFor = (values: Record<string, string>) =>
  workspaceFieldErrors((field) => values[field] ?? "");

describe("cadastro da empresa", () => {
  it("aceita só as siglas de estado", () => {
    expect(toStateCode(" pe ")).toBe("PE");
    expect(toStateCode("")).toBe("");
    expect(toStateCode("ESTADO")).toBeNull();
    expect(toStateCode("XX")).toBeNull();
  });

  it("recusa texto de exemplo sem barrar nome parecido", () => {
    expect(isExampleText("Cidade")).toBe(true);
    expect(isExampleText("RAZÃO SOCIAL")).toBe(true);
    expect(isExampleText("Cidade Ocidental")).toBe(false);
  });

  it("aponta o erro em cada campo", () => {
    expect(
      Object.keys(
        errorsFor({ addressCity: "CIDADE", addressRegion: "ESTADO", postalCode: "123" }),
      ).sort(),
    ).toEqual(["addressCity", "addressRegion", "postalCode"]);
    expect(
      errorsFor({ addressCity: "Recife", addressRegion: "PE", postalCode: "50000-000" }),
    ).toEqual({});
  });
});
