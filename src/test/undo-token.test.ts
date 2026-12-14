import { parseUndoToken, undoToken } from "@/features/undo/token";

const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

describe("token de desfazer", () => {
  it("ida e volta com e sem informação extra", () => {
    expect(parseUndoToken(undoToken("domain", id))).toEqual({ id, kind: "domain" });
    expect(parseUndoToken(undoToken("report", id))).toEqual({ id, kind: "report" });
    expect(parseUndoToken(undoToken("client", id, "active"))).toEqual({
      extra: "active",
      id,
      kind: "client",
    });
  });

  it("recusa tipo desconhecido, id inválido e sobras", () => {
    expect(parseUndoToken(`charge.${id}`)).toBeNull();
    expect(parseUndoToken("domain.123")).toBeNull();
    expect(parseUndoToken(`client.${id}.active.extra`)).toBeNull();
    expect(parseUndoToken(`client.${id}.DROP TABLE`)).toBeNull();
    expect(parseUndoToken(null)).toBeNull();
  });
});
