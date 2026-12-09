import {
  type ForecastCharge,
  type ForecastExpense,
  type ForecastService,
  cashForecast,
  forecastMonths,
  seriesDate,
} from "@/features/dashboard/forecast";

const today = "2026-12-06";

const service = (values: Partial<ForecastService> = {}): ForecastService => ({
  additional_fee: 0,
  additional_fee_is_revenue: true,
  billing_type: "monthly",
  client_id: "client-1",
  clients: { commercial_status: "active" },
  company_revenue: "1000.00",
  id: "service-1",
  next_due_date: "2026-12-10",
  promotional_cycles: null,
  promotional_cycles_used: 0,
  promotional_price: null,
  status: "active",
  ...values,
});

const pendingCharge = (values: Partial<ForecastCharge> = {}): ForecastCharge => ({
  additional_fee: 0,
  additional_fee_is_revenue: true,
  billing_day: 10,
  client_service_id: "service-1",
  client_services: { status: "active" },
  company_revenue: "1000.00",
  due_date: "2026-12-10",
  ...values,
});

const expense = (values: Partial<ForecastExpense> = {}): ForecastExpense => ({
  amount: "200.00",
  billing_day: 15,
  due_date: "2026-12-15",
  recurrence_active: true,
  recurrence_frequency: "monthly",
  recurrence_group_id: "series-1",
  status: "pending",
  ...values,
});

const byMonth = (forecast: ReturnType<typeof cashForecast>) =>
  Object.fromEntries(forecast.months.map((month) => [month.month, month]));

describe("previsão de caixa", () => {
  it("cobre o restante do mês atual e os dois seguintes", () => {
    expect(forecastMonths(today, 3)).toEqual([
      { end: "2026-12-31", start: "2026-12-01" },
      { end: "2027-01-31", start: "2027-01-01" },
      { end: "2027-02-28", start: "2027-02-01" },
    ]);
  });

  it("volta ao dia da série depois de um mês curto (ADR-0027)", () => {
    expect(seriesDate("2027-01-31", "monthly", 1, 31)).toBe("2027-02-28");
    expect(seriesDate("2027-01-31", "monthly", 2, 31)).toBe("2027-03-31");
    // A partir de uma ocorrência já cortada no dia 28, o dia da série devolve o 31.
    expect(seriesDate("2027-02-28", "monthly", 1, 31)).toBe("2027-03-31");
    expect(seriesDate("2026-12-01", "weekly", 2, 31)).toBe("2026-12-15");
  });

  it("não conta duas vezes o ciclo que já é cobrança pendente", () => {
    const months = byMonth(
      cashForecast({ charges: [pendingCharge()], expenses: [], services: [service()], today }),
    );
    expect(months["2026-12-01"]).toMatchObject({
      projectedRevenueCents: 0,
      receivableCents: 100000,
    });
    expect(months["2027-01-01"]).toMatchObject({ projectedRevenueCents: 100000 });
    expect(months["2027-02-01"]).toMatchObject({ projectedRevenueCents: 100000 });
  });

  it("usa o preço promocional só nos ciclos que restam da promoção", () => {
    const months = byMonth(
      cashForecast({
        charges: [pendingCharge({ company_revenue: "600.00" })],
        expenses: [],
        services: [
          service({ promotional_cycles: 3, promotional_cycles_used: 1, promotional_price: "600" }),
        ],
        today,
      }),
    );
    // Pendente de dezembro é o ciclo 2; janeiro é o 3 (último promocional); fevereiro, preço cheio.
    expect(months["2027-01-01"]?.projectedRevenueCents).toBe(60000);
    expect(months["2027-02-01"]?.projectedRevenueCents).toBe(100000);
  });

  it("soma o adicional só quando ele é receita, sem verba de mídia", () => {
    const months = byMonth(
      cashForecast({
        charges: [
          pendingCharge({ client_service_id: "a" }),
          pendingCharge({ billing_day: 12, client_service_id: "b", due_date: "2026-12-12" }),
        ],
        expenses: [],
        services: [
          service({ additional_fee: "50", id: "a" }),
          service({
            additional_fee: "80",
            additional_fee_is_revenue: false,
            id: "b",
            next_due_date: "2026-12-12",
          }),
        ],
        today,
      }),
    );
    expect(months["2027-01-01"]?.projectedRevenueCents).toBe(105000 + 100000);
  });

  it("deixa de fora serviço pausado, venda única e cliente em lista negra", () => {
    const forecast = cashForecast({
      charges: [pendingCharge({ client_services: { status: "paused" } })],
      expenses: [],
      services: [
        service({ status: "paused" }),
        service({ billing_type: "single", id: "single" }),
        service({ clients: { commercial_status: "blacklist" }, id: "blocked" }),
      ],
      today,
    });
    expect(forecast.months.every((month) => month.inCents === 0)).toBe(true);
  });

  it("deixa de fora o serviço ativo que ficou sem cobrança pendente", () => {
    // A cobrança foi excluída: nada será cobrado até alguém gerar a próxima na ficha.
    const forecast = cashForecast({
      charges: [],
      expenses: [],
      services: [service({ client_id: "client-9", next_due_date: "2026-12-08" })],
      today,
    });
    expect(forecast.months.every((month) => month.inCents === 0)).toBe(true);
    expect(forecast.stalledServiceClientIds).toEqual(["client-9"]);
  });

  it("projeta só a partir de hoje e separa o atraso e o sem data", () => {
    const forecast = cashForecast({
      charges: [
        pendingCharge({ due_date: "2026-10-10" }),
        pendingCharge({ client_service_id: null, company_revenue: "300", due_date: null }),
      ],
      expenses: [expense({ due_date: "2026-11-15", recurrence_group_id: null })],
      // O ciclo de novembro ainda não existe: só nasce quando o de outubro for pago.
      services: [service({ next_due_date: "2026-10-10" })],
      today,
    });
    const months = byMonth(forecast);
    expect(forecast.overdue).toEqual({ inCents: 100000, outCents: 20000 });
    expect(forecast.undatedInCents).toBe(30000);
    expect(months["2026-12-01"]?.projectedRevenueCents).toBe(100000);
    expect(months["2027-01-01"]?.projectedRevenueCents).toBe(100000);
  });

  it("repete a despesa mensal ativa a partir da ocorrência mais recente", () => {
    const forecast = cashForecast({
      charges: [],
      expenses: [
        expense({ due_date: "2026-11-15", status: "paid" }),
        expense(),
        expense({ amount: "90", due_date: "2026-12-20", recurrence_group_id: null }),
        expense({
          due_date: "2026-12-05",
          recurrence_active: false,
          recurrence_group_id: "stopped",
          status: "paid",
        }),
      ],
      services: [],
      today,
    });
    const months = byMonth(forecast);
    expect(months["2026-12-01"]).toMatchObject({ payableCents: 29000, projectedExpenseCents: 0 });
    expect(months["2027-01-01"]).toMatchObject({ payableCents: 0, projectedExpenseCents: 20000 });
    expect(months["2027-02-01"]).toMatchObject({ projectedExpenseCents: 20000 });
  });

  it("projeta a despesa bimestral no intervalo dela, não todo mês", () => {
    const forecast = cashForecast({
      charges: [],
      expenses: [expense({ due_date: "2026-11-15", recurrence_frequency: "bimonthly" })],
      services: [],
      today,
    });
    const months = byMonth(forecast);
    expect(months["2027-01-01"]).toMatchObject({ projectedExpenseCents: 20000 });
    expect(months["2027-02-01"]).toMatchObject({ projectedExpenseCents: 0 });
  });

  it("fecha o saldo do mês em centavos", () => {
    const forecast = cashForecast({
      charges: [pendingCharge({ company_revenue: "0.30", due_date: "2026-12-20" })],
      expenses: [expense({ amount: "0.10", recurrence_group_id: null })],
      services: [],
      today,
    });
    expect(forecast.months[0]).toMatchObject({ balanceCents: 20, inCents: 30, outCents: 10 });
  });
});
