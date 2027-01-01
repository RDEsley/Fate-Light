import { findRelatedRecords } from "@/features/search/related-records";

type Result = { data: { id: string }[] | null; error: { message: string } | null };

/** Construtor mínimo do PostgREST: cada tabela devolve o resultado combinado no teste. */
function fakeSupabase(results: Record<string, Result>) {
  const calls: Record<string, string[]> = {};
  const from = (table: string) => {
    calls[table] ??= [];
    const builder = {
      eq: () => builder,
      ilike: () => builder,
      limit: () => Promise.resolve(results[table] ?? { data: [], error: null }),
      or: (filter: string) => {
        calls[table]!.push(filter);
        return builder;
      },
      select: () => builder,
    };
    return builder;
  };
  return { calls, client: { from } as unknown as Parameters<typeof findRelatedRecords>[0] };
}

const ids = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `id-${index}` }));

describe("busca de clientes e empresas ligados aos registros", () => {
  it("procura a empresa também pela razão social", async () => {
    const { calls, client } = fakeSupabase({
      client_entities: { data: [{ id: "entity" }], error: null },
      clients: { data: [{ id: "client" }], error: null },
      own_products: { data: [{ id: "product" }], error: null },
    });
    const result = await findRelatedRecords(client, "workspace", "exemplo");
    expect(result).toEqual({
      clientIds: ["client"],
      entityIds: ["entity"],
      failed: false,
      productIds: ["product"],
      truncated: false,
    });
    expect(calls.client_entities?.[0]).toContain("legal_name.ilike");
  });

  it("avisa quando uma das consultas falha, em vez de parecer que nada combina", async () => {
    const { client } = fakeSupabase({
      client_entities: { data: null, error: { message: "timeout" } },
      clients: { data: [], error: null },
    });
    const result = await findRelatedRecords(client, "workspace", "exemplo");
    expect(result.failed).toBe(true);
  });

  it("marca a busca ampla demais", async () => {
    const { client } = fakeSupabase({
      client_entities: { data: [], error: null },
      clients: { data: ids(151), error: null },
    });
    expect((await findRelatedRecords(client, "workspace", "a")).truncated).toBe(true);
  });

  it("não consulta nada sem termo de busca", async () => {
    const { calls, client } = fakeSupabase({});
    expect((await findRelatedRecords(client, "workspace", "")).clientIds).toEqual([]);
    expect(calls).toEqual({});
  });
});
