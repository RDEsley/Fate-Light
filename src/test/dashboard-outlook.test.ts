import { cashForecast } from "@/features/dashboard/forecast";
import { monthOutlook } from "@/features/dashboard/outlook";

describe("resultado previsto do mês", () => {
  const today = "2026-12-10";
  const expense = {
    amount: "300.10",
    billing_day: null,
    due_date: "2026-12-20",
    id: "e1",
    recurrence_active: false,
    recurrence_frequency: null,
    recurrence_group_id: null,
    status: "pending",
  };
  const charge = {
    additional_fee: 0,
    additional_fee_is_revenue: false,
    billing_day: null,
    client_service_id: null,
    client_services: null,
    company_revenue: "1000.00",
    due_date: "2026-12-28",
    id: "c1",
  };

  it("soma o que já passou pela conta ao que ainda vence no mês", () => {
    const forecast = cashForecast({
      charges: [charge, { ...charge, due_date: "2027-01-05", id: "c2" }],
      expenses: [expense],
      services: [],
      today,
    });
    expect(monthOutlook({ expensesCents: 20_005, revenueCents: 50_000 }, forecast)).toMatchObject({
      expectedCents: { in: 100_000, out: 30_010 },
      month: "2026-12-01",
      resultCents: 99_985,
    });
  });

  it("deixa o atrasado fora do resultado e informa quanto é", () => {
    const forecast = cashForecast({
      charges: [{ ...charge, due_date: "2026-11-01" }],
      expenses: [{ ...expense, due_date: "2026-12-01" }],
      services: [],
      today,
    });
    expect(monthOutlook({ expensesCents: 0, revenueCents: 0 }, forecast)).toMatchObject({
      lateInCents: 100_000,
      lateOutCents: 30_010,
      resultCents: 0,
    });
  });
});
