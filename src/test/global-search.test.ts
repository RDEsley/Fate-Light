import { globalSearch } from "@/features/search/global-search";
import { createDemoClient } from "@/lib/demo/client";
import { buildDemoDataset, demoWorkspaceId } from "@/lib/demo/dataset";

const today = "2026-10-08";

describe("busca geral", () => {
  const search = async (query: string) => {
    const { groups } = await globalSearch(
      { supabase: createDemoClient(buildDemoDataset(today)), workspaceId: demoWorkspaceId },
      query,
      today,
    );
    return Object.fromEntries(groups.map((group) => [group.key, group]));
  };

  it("acha pelo nome do cliente o que está ligado a ele, com o total do filtro", async () => {
    const { charges, clients, domains, services } = await search("padaria");
    expect(clients.hits.map((hit) => hit.title)).toContain("Padaria Pão Dourado");
    expect(charges.total).toBeGreaterThan(0);
    expect(charges.hits.length).toBeLessThanOrEqual(5);
    expect(domains.hits[0]?.title).toBe("paodourado.example");
    expect(services.total).toBe(0);
  });

  it("acha o cliente pela marca dele e ignora acento", async () => {
    const { clients } = await search("unidade centro");
    expect(clients.hits.map((hit) => hit.title)).toContain("Clínica Bem Viver");
    expect((await search("clinica")).clients.total).toBeGreaterThan(0);
  });

  it("leva o termo inteiro para a lista da seção", async () => {
    const { charges } = await search("a & b");
    expect(charges.allHref).toBe("/cobrancas?q=a%20%26%20b");
    expect(charges.failed).toBe(false);
  });
});
