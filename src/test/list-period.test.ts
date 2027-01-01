import {
  currentMonthPeriod,
  describeListPeriod,
  parseListPeriod,
  periodInstants,
  resolveListPeriod,
  startOfDayInstant,
  writeListPeriod,
} from "@/features/search/list-period";

describe("recorte de datas das listas", () => {
  it("aceita intervalo completo ou só uma das pontas", () => {
    expect(parseListPeriod("2026-12-01", "2026-12-31")).toEqual({
      end: "2026-12-31",
      start: "2026-12-01",
    });
    expect(parseListPeriod(undefined, "2026-12-31")).toEqual({ end: "2026-12-31", start: null });
    expect(parseListPeriod("2026-12-01", undefined)).toEqual({ end: null, start: "2026-12-01" });
  });

  it("ignora datas inválidas e intervalo invertido", () => {
    expect(parseListPeriod(undefined, undefined)).toBeNull();
    expect(parseListPeriod("2026-02-30", "x")).toBeNull();
    expect(parseListPeriod("2026-12-31", "2026-12-01")).toBeNull();
    expect(parseListPeriod("2026-02-30", "2026-12-31")).toEqual({
      end: "2026-12-31",
      start: null,
    });
  });

  it("começa o dia no fuso do workspace, não em UTC", () => {
    expect(startOfDayInstant("2026-12-01", "America/Sao_Paulo")).toBe("2026-12-01T03:00:00.000Z");
    expect(startOfDayInstant("2026-12-01", "UTC")).toBe("2026-12-01T00:00:00.000Z");
    // Dia em que o horário de verão começa em Nova York: meia-noite ainda é UTC-5.
    expect(startOfDayInstant("2026-03-08", "America/New_York")).toBe("2026-03-08T05:00:00.000Z");
    expect(startOfDayInstant("2026-03-09", "America/New_York")).toBe("2026-03-09T04:00:00.000Z");
  });

  it("inclui o último dia inteiro, até a meia-noite seguinte", () => {
    // Pagamento às 22h de Brasília em 31/12 é 01/01 01:00 UTC: precisa entrar em dezembro.
    expect(periodInstants({ end: "2026-12-31", start: "2026-12-01" }, "America/Sao_Paulo")).toEqual(
      { gte: "2026-12-01T03:00:00.000Z", lt: "2027-01-01T03:00:00.000Z" },
    );
    expect(periodInstants({ end: null, start: "2026-12-01" }, "UTC").lt).toBeNull();
  });

  it("abre no mês atual e dá ao filtro e à busca o histórico inteiro", () => {
    const today = "2028-02-10";
    const month = { end: "2028-02-29", month: true, start: "2028-02-01" };
    expect(currentMonthPeriod(today)).toEqual(month);
    expect(resolveListPeriod({}, { narrowed: false, today })).toEqual(month);
    expect(resolveListPeriod({}, { narrowed: true, today })).toBeNull();
    expect(resolveListPeriod({ period: "month" }, { narrowed: true, today })).toEqual(month);
    expect(resolveListPeriod({ period: "all" }, { narrowed: false, today })).toBeNull();
    // Datas escolhidas valem mais que o atalho que tenha sobrado na URL.
    expect(
      resolveListPeriod({ from: "2028-01-01", period: "all" }, { narrowed: false, today }),
    ).toEqual({ end: null, start: "2028-01-01" });
  });

  it("grava na URL o que devolve o mesmo período ao ser lido", () => {
    const today = "2026-12-06";
    const custom = { end: "2026-11-30", start: "2026-11-01" };
    for (const narrowed of [false, true]) {
      for (const period of [null, currentMonthPeriod(today), custom]) {
        const search = new URLSearchParams();
        writeListPeriod(search, period, narrowed);
        expect(resolveListPeriod(Object.fromEntries(search), { narrowed, today })).toEqual(period);
      }
    }
    const search = new URLSearchParams();
    writeListPeriod(search, currentMonthPeriod(today), false);
    expect(search.toString()).toBe("");
  });

  it("descreve o recorte em DD/MM/AAAA", () => {
    expect(describeListPeriod({ end: "2026-12-31", start: "2026-12-01" })).toBe(
      "01/12/2026 a 31/12/2026",
    );
    expect(describeListPeriod({ end: "2026-12-31", start: null })).toBe("Até 31/12/2026");
    expect(describeListPeriod({ end: null, start: "2026-12-01" })).toBe("Desde 01/12/2026");
  });
});
