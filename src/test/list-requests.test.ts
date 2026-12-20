import { chargeListRequest } from "@/features/charges/list-request";
import { expenseListRequest, expenseSearchFilter } from "@/features/mvp/expense-list-request";

const noRelated = { clientIds: [], entityIds: [] };

/** Consulta falsa que só guarda as ordenações pedidas. */
function recorder() {
  const orders: string[] = [];
  const chain: object = new Proxy(
    {},
    {
      get: (_target, method) => (column: string) => {
        if (method === "order") orders.push(column);
        return chain;
      },
    },
  );
  return { context: { supabase: chain, workspaceId: "w" } as never, orders };
}

describe("consultas das listas financeiras", () => {
  const filters = { clientId: null, entityId: null, instants: null, period: null, search: null };
  const dates = { nextWeek: "2026-12-26", today: "2026-12-19" };

  it("desempata pelo id para a paginação não repetir nem pular registros do mesmo dia", () => {
    const charges = recorder();
    chargeListRequest(charges.context, { ...filters, ...dates }, "pending");
    expect(charges.orders).toEqual(["due_date", "id"]);

    const expenses = recorder();
    expenseListRequest(
      expenses.context,
      { ...filters, ...dates, dueWindow: "all", scope: "all" },
      "paid",
    );
    expect(expenses.orders).toEqual(["paid_at", "id"]);
  });

  it("busca a categoria pelo nome mostrado na tela, sem acento nem maiúscula", () => {
    expect(expenseSearchFilter("hospedagem", noRelated)).toContain("category.in.(hosting)");
    expect(expenseSearchFilter("Dominio", noRelated)).toContain("category.in.(domains)");
    expect(expenseSearchFilter("aluguel", noRelated)).not.toContain("category.in");
  });
});
