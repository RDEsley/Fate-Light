import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  calls: [] as { filters: [string, unknown][]; update?: unknown }[],
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: vi.fn(async () => ({
    supabase: {
      from: () => {
        const call: (typeof mocks.calls)[number] = { filters: [] };
        mocks.calls.push(call);
        const builder = {
          eq: (column: string, value: unknown) => {
            call.filters.push([column, value]);
            return builder;
          },
          neq: (column: string, value: unknown) => {
            call.filters.push([`not ${column}`, value]);
            return builder;
          },
          maybeSingle: async () => ({
            data: { id: expenseId, recurrence_group_id: groupId },
            error: null,
          }),
          select: () => builder,
          then: (resolve: (value: { error: null }) => void) => resolve({ error: null }),
          update: (values: unknown) => {
            call.update = values;
            return builder;
          },
        };
        return builder;
      },
    },
    workspaceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  })),
}));

import { setExpensePaidByCompany } from "@/app/_actions/mvp";

const expenseId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const groupId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

describe("setExpensePaidByCompany", () => {
  beforeEach(() => {
    mocks.calls.length = 0;
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
  });

  it("marca a série inteira, inclusive as ocorrências já pagas", async () => {
    const formData = new FormData();
    formData.set("id", expenseId);
    formData.set("value", "on");

    await expect(setExpensePaidByCompany(formData)).rejects.toThrow(
      "status=expense-paid-by-company",
    );
    const update = mocks.calls.find((call) => call.update);
    expect(update?.update).toEqual({ paid_by_company: true });
    expect(update?.filters).toContainEqual(["recurrence_group_id", groupId]);
    // Nenhum corte por sequência ou situação: a ocorrência paga entra junto.
    expect(update?.filters.map(([column]) => column)).not.toContain("recurrence_sequence");
    expect(update?.filters.map(([column]) => column)).not.toContain("status");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard");
  });
});
