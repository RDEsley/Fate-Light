import { describe, expect, it } from "vitest";

import { financialReturnToSchema } from "@/features/mvp/schemas";
import { pathOnly, withSearch } from "@/lib/navigation/search-params";

describe("volta para onde o usuário estava", () => {
  it("mantém os filtros da lista e troca o status sem duplicar", () => {
    expect(withSearch("/cobrancas?state=overdue&page=2&status=paid", { status: "paid" })).toBe(
      "/cobrancas?state=overdue&page=2&status=paid",
    );
    expect(withSearch("/despesas", { focus: "abc", status: "created" })).toBe(
      "/despesas?focus=abc&status=created",
    );
    expect(withSearch("/clientes/1#cobrancas-pendentes", { status: "charge-created" })).toBe(
      "/clientes/1?status=charge-created#cobrancas-pendentes",
    );
    expect(withSearch("/alertas?focus=x", { focus: null })).toBe("/alertas");
    expect(pathOnly("/cobrancas?state=pending")).toBe("/cobrancas");
  });

  it("aceita a lista com a busca atual e recusa destinos fora do sistema", () => {
    for (const ok of [
      "/cobrancas",
      "/cobrancas?state=overdue&q=site&page=2",
      "/despesas?from=2026-12-01&to=2026-12-31&scope=company",
      "/clientes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "/dominios?q=exemplo.com.br&state=expiring",
      // URLSearchParams não codifica o asterisco.
      `/cobrancas?${new URLSearchParams({ q: "plano * básico" })}`,
      // A maior busca que a tela aceita, só com caracteres de três bytes.
      `/cobrancas?${new URLSearchParams({ q: "€".repeat(80), state: "overdue" })}`,
    ]) {
      expect(financialReturnToSchema.safeParse(ok).success).toBe(true);
    }
    for (const bad of [
      "https://example.test/cobrancas",
      "//example.test",
      "/cobrancas?next=<script>",
      "/configuracoes",
      "/cobrancasx",
      "/clientes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa?x=1",
    ]) {
      expect(financialReturnToSchema.safeParse(bad).success).toBe(false);
    }
  });
});
