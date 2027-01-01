import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/workspace-context", () => ({ requireWorkspaceContext: vi.fn() }));

import { getAttentionItems } from "@/features/alerts/attention";

type Rows = Record<string, unknown>[];

/**
 * Cliente mínimo: cada tabela devolve as linhas dadas, com `count` igual ao total. `is` e `lte`
 * filtram de verdade, porque a central faz duas consultas de cobranças: com prazo e sem data.
 */
function fakeSupabase(tables: Record<string, Rows>) {
  return {
    from: (table: string) => {
      let rows = tables[table] ?? [];
      const builder: Record<string, unknown> = {
        is: (column: string, value: unknown) => {
          rows = rows.filter((row) => (row[column] ?? null) === value);
          return builder;
        },
        lte: (column: string, value: string) => {
          rows = rows.filter((row) => {
            const cell = row[column];
            return typeof cell === "string" && cell <= value;
          });
          return builder;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(resolve({ count: rows.length, data: rows, error: null })),
      };
      for (const method of ["select", "eq", "in", "not", "order", "limit"]) {
        builder[method] = () => builder;
      }
      return builder;
    },
  };
}

function context(tables: Record<string, Rows>) {
  return {
    supabase: fakeSupabase(tables),
    workspaceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    workspaceTimezone: "America/Sao_Paulo",
  } as never;
}

const charge = (
  id: string,
  serviceStatus: string | null,
  dueDate: string | null = "2026-01-10",
) => ({
  client_entities: null,
  client_services: serviceStatus ? { status: serviceStatus } : null,
  clients: { name: "Padaria Sol" },
  created_at: "2026-01-05T15:00:00.000Z",
  description: `Cobrança ${id}`,
  due_date: dueDate,
  gross_total: 100,
  id,
});

describe("central de alertas", () => {
  it("tira do radar as cobranças de serviço pausado e desconta do total", async () => {
    const attention = await getAttentionItems(
      context({
        charges: [charge("avulsa", null), charge("ativa", "active"), charge("pausada", "paused")],
        workspace_settings: [{ default_alert_offsets: [7] }],
      }),
    );

    expect(attention.items.map((item) => item.id)).toEqual(["charge-ativa", "charge-avulsa"]);
    expect(attention.total).toBe(2);
  });

  it("mantém a cobrança sem data pendente, sem prazo, até ser paga", async () => {
    const attention = await getAttentionItems(
      context({
        charges: [
          charge("vencida", null),
          charge("sem-data", null, null),
          charge("sem-data-pausada", "paused", null),
        ],
      }),
    );

    const undated = attention.items.find((item) => item.id === "charge-sem-data");
    expect(undated).toMatchObject({
      date: "2026-01-05",
      meta: "Padaria Sol · sem data prevista",
      severity: "warning",
      title: "Cobrança sem data: Cobrança sem-data",
      undated: true,
    });
    expect(attention.items.some((item) => item.id === "charge-sem-data-pausada")).toBe(false);
    expect(attention.undated).toBe(1);
    expect(attention.total).toBe(2);
  });

  it("mantém lembretes avulsos e ordena o que está vencido primeiro", async () => {
    const attention = await getAttentionItems(
      context({
        manual_alerts: [
          {
            client_id: null,
            clients: null,
            due_on: "2099-01-01",
            id: "m1",
            notes: null,
            recurrence: "none",
            severity: "warning",
            title: "Revisar contrato",
          },
        ],
        charges: [charge("vencida", null)],
      }),
    );

    expect(attention.items.map((item) => item.source)).toEqual(["charge", "manual"]);
    expect(attention.items[0]?.title).toBe("Cobrança vencida: Cobrança vencida");
  });

  it("avisa do domínio 30 dias antes mesmo com antecedência menor e acha a despesa criada", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-10T15:00:00.000Z"));
    const domain = { client_entities: null, clients: null };
    const attention = await getAttentionItems(
      context({
        domains: [
          { ...domain, domain: "perto.com", expires_on: "2026-07-07", id: "d1" },
          { ...domain, domain: "longe.com", expires_on: "2026-07-20", id: "d2" },
        ],
        expenses: [
          {
            description: "Renovação de perto.com",
            domain_id: "d1",
            domain_renewal_on: "2026-07-07",
            due_date: "2026-07-07",
            id: "e1",
            status: "pending",
          },
        ],
        workspace_settings: [{ default_alert_offsets: [3] }],
      }),
    );
    vi.useRealTimers();

    const domains = attention.items.filter((item) => item.source === "domain");
    expect(domains.map((item) => item.subject)).toEqual(["perto.com"]);
    expect(domains[0]?.renewalExpenseId).toBe("e1");
  });

  it("descreve despesas, domínios e reajustes conforme o prazo", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-10T15:00:00.000Z"));
    const attention = await getAttentionItems(
      context({
        client_services: [
          {
            client_id: "c1",
            clients: { name: "Padaria Sol" },
            id: "s1",
            name: "Gestão",
            next_adjustment_date: "2026-06-01",
          },
          {
            client_id: "c1",
            clients: null,
            id: "s2",
            name: "Site",
            next_adjustment_date: "2026-06-20",
          },
        ],
        domains: [
          {
            client_entities: null,
            clients: null,
            domain: "a.com",
            expires_on: "2026-06-01",
            id: "d1",
          },
          {
            client_entities: null,
            clients: null,
            domain: "b.com",
            expires_on: "2026-06-10",
            id: "d2",
          },
          {
            client_entities: null,
            clients: null,
            domain: "c.com",
            expires_on: "2026-06-30",
            id: "d3",
          },
        ],
        expenses: [
          {
            amount: 50,
            client_entities: { display_name: "Loja" },
            clients: { name: "Padaria Sol" },
            description: "Servidor",
            due_date: "2026-06-01",
            expense_type: "fixed",
            id: "e1",
            recurrence_active: true,
            recurrence_frequency: "monthly",
            recurrence_group_id: "g1",
          },
          {
            amount: 20,
            client_entities: null,
            clients: null,
            description: "Licença",
            due_date: "2026-06-10",
            expense_type: "variable",
            id: "e2",
            recurrence_active: false,
            recurrence_frequency: null,
            recurrence_group_id: null,
          },
          {
            amount: 30,
            client_entities: null,
            clients: null,
            description: "Domínio",
            due_date: "2026-06-20",
            expense_type: "variable",
            id: "e3",
            recurrence_active: false,
            recurrence_frequency: null,
            recurrence_group_id: null,
          },
        ],
        workspace_settings: [{ default_alert_offsets: [30] }],
      }),
    );
    vi.useRealTimers();

    const titles = attention.items.map((item) => item.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        "Despesa vencida: Servidor",
        "Despesa vence hoje: Licença",
        "Despesa próxima: Domínio",
        "Domínio expirado: a.com",
        "Domínio expira hoje: b.com",
        "Domínio vence em 30/06/2026: c.com",
        "Reajuste pendente: Gestão",
        "Revisar reajuste: Site",
      ]),
    );
    const monthly = attention.items.find((item) => item.id === "expense-e1");
    expect(monthly).toMatchObject({ recurring: true, owner: "Padaria Sol · Loja" });
    expect(attention.items.find((item) => item.id === "expense-e2")?.owner).toBeNull();
    expect(attention.total).toBe(8);
  });
});
