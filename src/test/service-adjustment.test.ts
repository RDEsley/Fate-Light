import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/workspace-context", () => ({ requireWorkspaceContext: mocks.context }));

import { completeServiceAdjustment } from "@/app/_actions/client-services";
import { clientServiceSchema } from "@/features/mvp/schemas";

const workspaceId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const clientId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const serviceId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const baseService = {
  additionalFee: "",
  additionalFeeIsRevenue: "revenue",
  billingType: "monthly",
  description: "",
  discountType: "none",
  discountValue: "0",
  installmentCount: "1",
  listPrice: "300.00",
  mediaBudget: "",
  name: "Gestão",
  nextDueDate: "2027-01-10",
  notes: "",
  promotionalCycles: "",
  promotionalPrice: "",
  serviceId: "",
  startDate: "2026-12-04",
};

describe("lembrete de reajuste", () => {
  it("aceita o novo valor mensal no lugar do percentual, inclusive acima de 100%", () => {
    const parsed = clientServiceSchema.safeParse({
      ...baseService,
      adjustmentIntervalMonths: "1",
      adjustmentRate: "",
      adjustmentRepeats: "once",
      adjustmentTargetPrice: "700.00",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({
      adjustmentRate: null,
      adjustmentRepeats: false,
      adjustmentTargetPrice: 700,
    });
  });

  it("recusa lembrete sem referência e percentual acima de 100", () => {
    const withoutReference = clientServiceSchema.safeParse({
      ...baseService,
      adjustmentIntervalMonths: "6",
      adjustmentRate: "",
      adjustmentTargetPrice: "",
    });
    expect(withoutReference.success).toBe(false);

    const tooHigh = clientServiceSchema.safeParse({
      ...baseService,
      adjustmentIntervalMonths: "6",
      adjustmentRate: "120",
      adjustmentTargetPrice: "",
    });
    expect(tooHigh.success).toBe(false);
  });

  it("sem o modo no formulário, o lembrete continua recorrente", () => {
    const parsed = clientServiceSchema.safeParse({
      ...baseService,
      adjustmentIntervalMonths: "6",
      adjustmentRate: "5",
    });
    expect(parsed.success && parsed.data.adjustmentRepeats).toBe(true);
  });
});

describe("registrar o reajuste feito", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
  });

  function context(service: { adjustment_interval_months: number; adjustment_repeats: boolean }) {
    const updates: unknown[] = [];
    const filters: unknown[][] = [];
    const chain = {
      eq: (...args: unknown[]) => {
        filters.push(args);
        return chain;
      },
      maybeSingle: async () => ({
        data: updates.length ? { id: serviceId } : service,
        error: null,
      }),
      select: () => chain,
      update: (values: unknown) => {
        updates.push(values);
        return chain;
      },
    };
    mocks.context.mockResolvedValue({
      supabase: { from: () => chain },
      workspaceId,
      workspaceTimezone: "America/Sao_Paulo",
    });
    return { filters, updates };
  }

  function form(dueOn: string) {
    const data = new FormData();
    data.set("clientId", clientId);
    data.set("id", serviceId);
    data.set("dueOn", dueOn);
    return data;
  }

  it("no recorrente, avança para o primeiro intervalo depois de hoje", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-08T12:00:00Z"), toFake: ["Date"] });
    const { filters, updates } = context({
      adjustment_interval_months: 3,
      adjustment_repeats: true,
    });

    await expect(completeServiceAdjustment(form("2026-06-10"))).rejects.toThrow(
      /status=adjustment-advanced/,
    );
    // 10/06 + 3 = 10/09 (passou) + 3 = 10/12: a primeira revisão que ainda vem.
    expect(updates).toEqual([{ next_adjustment_date: "2026-12-10" }]);
    expect(filters).toContainEqual(["workspace_id", workspaceId]);
    // A data da tela vai no filtro: o segundo clique não avança de novo.
    expect(filters).toContainEqual(["next_adjustment_date", "2026-06-10"]);
    vi.useRealTimers();
  });

  it("mantém o dia da revisão depois de passar por um mês mais curto", async () => {
    vi.useFakeTimers({ now: new Date("2027-03-05T12:00:00Z"), toFake: ["Date"] });
    const { updates } = context({ adjustment_interval_months: 1, adjustment_repeats: true });

    await expect(completeServiceAdjustment(form("2027-01-31"))).rejects.toThrow(
      /status=adjustment-advanced/,
    );
    expect(updates).toEqual([{ next_adjustment_date: "2027-03-31" }]);
    vi.useRealTimers();
  });

  it("no lembrete único, encerra o lembrete e limpa o novo valor", async () => {
    const { updates } = context({ adjustment_interval_months: 1, adjustment_repeats: false });

    await expect(completeServiceAdjustment(form("2026-12-10"))).rejects.toThrow(
      /status=adjustment-closed/,
    );
    expect(updates).toEqual([
      {
        adjustment_interval_months: null,
        adjustment_rate: null,
        adjustment_repeats: true,
        adjustment_target_price: null,
        next_adjustment_date: null,
      },
    ]);
  });
});
