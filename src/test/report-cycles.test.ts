import { describe, expect, it } from "vitest";

import { parsePeriodToken, parseReportSettingsForm } from "@/features/reports/forms";
import { monthsByClient } from "@/features/reports/month-availability";
import {
  cyclePeriod,
  cycleStartOf,
  isAlignedPeriodStart,
  periodLabel,
  previousPeriod,
  previousPeriodNoun,
} from "@/features/reports/periods";
import { describeReminder, dueReportReminders } from "@/features/reports/reminder";
import { cycleMismatch, parseReportFile, toImportPayload } from "@/features/reports/schema";
import { buildReportView } from "@/features/reports/view";

describe("período por ciclo de cobrança", () => {
  it("vai do dia do ciclo à véspera do mesmo dia no mês seguinte, inclusive na virada do ano", () => {
    expect(cyclePeriod("2026-11-14")).toEqual({
      end: "2026-12-13",
      kind: "cycle",
      start: "2026-11-14",
    });
    expect(cyclePeriod("2026-12-09").end).toBe("2027-01-08");
    expect(cyclePeriod("2027-01-28").end).toBe("2027-02-27");
    expect(cyclePeriod("2026-11-01").end).toBe("2026-11-30");
  });

  it("acha o ciclo de uma data e o ciclo anterior", () => {
    expect(cycleStartOf("2026-12-13", 14)).toBe("2026-11-14");
    expect(cycleStartOf("2026-12-14", 14)).toBe("2026-12-14");
    expect(cycleStartOf("2027-01-05", 9)).toBe("2026-12-09");
    expect(previousPeriod(cyclePeriod("2027-01-14"))).toEqual(cyclePeriod("2026-12-14"));
  });

  it("só aceita início de ciclo entre os dias 1 e 28", () => {
    expect(isAlignedPeriodStart("cycle", "2026-11-28")).toBe(true);
    expect(isAlignedPeriodStart("cycle", "2026-11-29")).toBe(false);
    expect(isAlignedPeriodStart("cycle", "2026-02-30")).toBe(false);
    expect(() => cycleStartOf("2026-12-01", 30)).toThrow();
  });

  it("descreve o ciclo com as duas datas", () => {
    expect(periodLabel(cyclePeriod("2026-11-14"))).toBe("ciclo de 14/11/2026 a 13/12/2026");
    expect(previousPeriodNoun("cycle")).toBe("ciclo anterior");
    expect(previousPeriodNoun("month")).toBe("mês anterior");
  });

  it("aceita o ciclo no endereço e na escolha do período", () => {
    expect(parsePeriodToken("cycle.2026-11-14")).toEqual({ kind: "cycle", start: "2026-11-14" });
    expect(parsePeriodToken("cycle.2026-11-30")).toBeNull();
  });
});

describe("arquivo no formato 2", () => {
  const file = {
    client_key: "cliente-exemplo",
    periods: [
      { conversions: 12, kind: "cycle", spend: "800.50", start: "2026-10-09" },
      { conversions: 15, kind: "cycle", spend: 820, start: "2026-11-09" },
    ],
    report: { highlight: "Mais pedidos.", period: { kind: "cycle", start: "2026-11-09" } },
    schema_version: 2,
    template: "local_service",
  };

  it("aceita ciclos e monta o payload com o fim certo", () => {
    const parsed = parseReportFile(JSON.stringify(file));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const payload = toImportPayload(parsed.data, "client-1");
    expect(payload.periods.map((period) => [period.period_start, period.period_end])).toEqual([
      ["2026-10-09", "2026-11-08"],
      ["2026-11-09", "2026-12-08"],
    ]);
    expect(payload.report).toMatchObject({ period_end: "2026-12-08", period_kind: "cycle" });
    expect(payload.client_key).toBe("cliente-exemplo");
  });

  it("o formato 1 continua aceito, mas sem ciclo", () => {
    const monthly = {
      ...file,
      periods: [{ kind: "month", start: "2026-11-01" }],
      report: null,
      schema_version: 1,
    };
    expect(parseReportFile(JSON.stringify(monthly)).success).toBe(true);
    const cycleInV1 = parseReportFile(JSON.stringify({ ...file, schema_version: 1 }));
    expect(cycleInV1.success).toBe(false);
    if (!cycleInV1.success) expect(cycleInV1.issues.join(" ")).toContain("formato 2");
  });

  it("recusa ciclo depois do dia 28 e ciclos com dias diferentes no mesmo arquivo", () => {
    const late = parseReportFile(
      JSON.stringify({ ...file, periods: [{ kind: "cycle", start: "2026-11-29" }], report: null }),
    );
    expect(late.success).toBe(false);
    const mixed = parseReportFile(
      JSON.stringify({
        ...file,
        periods: [file.periods[0], { kind: "cycle", start: "2026-11-14" }],
        report: null,
      }),
    );
    expect(mixed.success).toBe(false);
    if (!mixed.success) expect(mixed.issues.join(" ")).toContain("mesmo dia");
  });

  it("confere o ciclo do arquivo contra o dia do cliente antes de gravar", () => {
    const parsed = parseReportFile(JSON.stringify(file));
    if (!parsed.success) throw new Error("arquivo de teste inválido");
    expect(cycleMismatch(parsed.data, 9)).toBeNull();
    expect(cycleMismatch(parsed.data, 14)).toContain("dia 14");
    expect(cycleMismatch(parsed.data, null)).toContain("não tem dia de ciclo");
  });
});

describe("configuração do dia do ciclo", () => {
  const form = (cycleStartDay: string) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({
      anchor: "billing",
      cycleStartDay,
      frequency: "monthly",
      leadDays: "1",
      reportKey: "cliente-exemplo-b",
      template: "local_service",
    })) {
      data.set(key, value);
    }
    return data;
  };

  it("vazio é mês civil; 1 a 28 é ciclo; o resto é recusado", () => {
    const empty = parseReportSettingsForm(form(""), null, "2026-12-14");
    expect(empty.success && empty.data.cycle_start_day).toBeNull();
    const cycle = parseReportSettingsForm(form("14"), null, "2026-12-14");
    expect(cycle.success && cycle.data.cycle_start_day).toBe(14);
    expect(parseReportSettingsForm(form("29"), null, "2026-12-14").success).toBe(false);
    expect(parseReportSettingsForm(form("0"), null, "2026-12-14").success).toBe(false);
    expect(parseReportSettingsForm(form("dia"), null, "2026-12-14").success).toBe(false);
  });
});

describe("lembrete por ciclo", () => {
  const settings = {
    activeFrom: "2026-11-01",
    anchor: "billing" as const,
    cycleStartDay: 14,
    dayOfMonth: null,
    frequency: "monthly" as const,
    leadDays: 1,
    weekday: null,
  };

  it("cobra o último ciclo fechado e nunca antes de ele terminar", () => {
    // Ciclo de 14/11 a 13/12; vencimento dia 14: um dia antes seria o último dia do ciclo.
    const due = dueReportReminders(
      settings,
      { billingDay: 14, dueDates: ["2026-12-14"] },
      "2026-12-15",
      new Set(),
    );
    expect(due.at(-1)).toMatchObject({
      anchorOn: "2026-12-14",
      period: { end: "2026-12-13", kind: "cycle", start: "2026-11-14" },
      sendOn: "2026-12-14",
    });
  });

  it("dia fixo antes do fim do ciclo passa para o mês seguinte", () => {
    const due = dueReportReminders(
      { ...settings, anchor: "day_of_month", dayOfMonth: 5, leadDays: 0 },
      { billingDay: null, dueDates: [] },
      "2027-01-10",
      new Set(),
    );
    expect(due.at(-1)).toMatchObject({
      anchorOn: "2027-01-05",
      period: { start: "2026-11-14" },
    });
  });

  it("ciclo enviado some e a frase da configuração fala do ciclo", () => {
    const due = dueReportReminders(
      settings,
      { billingDay: 14, dueDates: [] },
      "2026-12-15",
      new Set(["2026-11-14"]),
    );
    expect(due.some((reminder) => reminder.period.start === "2026-11-14")).toBe(false);
    expect(describeReminder(settings, { billingDay: 14, dueDates: [] })).toContain(
      "ciclo anterior",
    );
  });
});

describe("tela do relatório por ciclo", () => {
  const row = (start: string, conversions: number) => ({
    breakdowns: {},
    clicks: 100,
    conversions,
    impressions: 1000,
    period_end: cyclePeriod(start).end,
    period_kind: "cycle",
    period_start: start,
    revenue: null,
    spend: 500,
  });

  it("compara com o ciclo anterior e mostra a evolução por ciclo", () => {
    const view = buildReportView({
      managementStart: "2026-09-14",
      metrics: [row("2026-10-14", 20), row("2026-11-14", 25)],
      period: cyclePeriod("2026-11-14"),
      targets: { costPerResult: null, roas: null },
      template: "local_service",
    });
    expect(view.comparisons[0].label).toBe("vs. ciclo anterior");
    expect(view.comparisons[0].metrics?.conversions).toBe(20);
    expect(view.evolutionKind).toBe("cycle");
    expect(view.evolution.map((item) => item.start)).toEqual(["2026-10-14", "2026-11-14"]);
  });

  it("o calendário põe o ciclo no mês em que começa e prefere o ciclo ao mês civil", () => {
    const months = monthsByClient(
      [
        { client_id: "c1", period_kind: "month", period_start: "2026-11-01" },
        { client_id: "c1", period_kind: "cycle", period_start: "2026-11-14" },
        { client_id: "c1", period_kind: "month", period_start: "2026-10-01" },
      ],
      [],
    );
    expect(months.c1["2026-11-01"]).toMatchObject({ kind: "cycle", start: "2026-11-14" });
    expect(months.c1["2026-10-01"]).toMatchObject({ kind: "month", start: "2026-10-01" });
  });
});
