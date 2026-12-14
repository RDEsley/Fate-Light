import { describe, expect, it } from "vitest";

import {
  managementStart,
  parsePeriodToken,
  parseReportContentForm,
  parseReportSettingsForm,
  recentMonthOptions,
  suggestReportKey,
} from "@/features/reports/forms";
import {
  cardMetrics,
  formatMetric,
  formatVariation,
  monthlyBaseline,
  splitSeries,
  toPeriodMetrics,
  variationTone,
  type MetricsRow,
} from "@/features/reports/metrics";
import {
  addMonths,
  isAlignedPeriodStart,
  monthPeriod,
  periodLabel,
  previousPeriod,
  shortMonthLabel,
  weekPeriod,
} from "@/features/reports/periods";
import {
  parseReportFile,
  readActions,
  readBreakdowns,
  toImportPayload,
} from "@/features/reports/schema";
import { reportSuggestions } from "@/features/reports/suggestions";
import { buildReportView } from "@/features/reports/view";

const row = (start: string, values: Partial<MetricsRow> = {}): MetricsRow => ({
  clicks: 1000,
  conversions: 40,
  impressions: 50000,
  period_end: monthPeriod(start).end,
  period_kind: "month",
  period_start: start,
  revenue: null,
  spend: "1200.00",
  ...values,
});

describe("report periods", () => {
  it("alinha mês no dia 1 e semana na segunda-feira", () => {
    expect(monthPeriod("2027-02-14")).toEqual({
      end: "2027-02-28",
      kind: "month",
      start: "2027-02-01",
    });
    // 2026-12-10 é quinta-feira.
    expect(weekPeriod("2026-12-10")).toEqual({
      end: "2026-12-13",
      kind: "week",
      start: "2026-12-07",
    });
    expect(isAlignedPeriodStart("month", "2026-11-01")).toBe(true);
    expect(isAlignedPeriodStart("month", "2026-11-02")).toBe(false);
    expect(isAlignedPeriodStart("week", "2026-12-07")).toBe(true);
    expect(isAlignedPeriodStart("week", "2026-12-08")).toBe(false);
  });

  it("anda entre meses e semanas sem transbordar o ano", () => {
    expect(addMonths("2026-01-01", -1)).toBe("2025-12-01");
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01");
    expect(previousPeriod(monthPeriod("2026-01-01")).start).toBe("2025-12-01");
    expect(previousPeriod(weekPeriod("2026-12-07")).start).toBe("2026-11-30");
  });

  it("escreve o período por extenso e abreviado", () => {
    expect(periodLabel(monthPeriod("2026-11-01"))).toBe("novembro de 2026");
    expect(periodLabel(weekPeriod("2026-12-07"))).toBe("semana de 07/12/2026 a 13/12/2026");
    expect(shortMonthLabel("2026-03-01")).toBe("mar/26");
  });
});

describe("report file", () => {
  const file = {
    baseline: { conversions: 90, end: "2026-05-31", spend: 3000, start: "2026-03-01" },
    client_key: "pao-dourado",
    periods: [
      {
        channels: [{ label: "WhatsApp", value: 30 }],
        clicks: 1500,
        conversions: 41.25,
        impressions: 52000,
        kind: "month",
        spend: "1520.5",
        start: "2026-06-01",
        top_services: [{ conversions: 20, label: "Encomendas", spend: 800 }],
      },
    ],
    report: {
      actions: [{ action: "Campanha por bairro", front: "Anúncios" }],
      highlight: "Mês recorde.",
      next_steps: ["Testar novo público"],
      period: { kind: "month", start: "2026-06-01" },
    },
    schema_version: 1,
    template: "local_service",
  };

  it("normaliza dinheiro em texto com duas casas e monta o payload do banco", () => {
    const parsed = parseReportFile(JSON.stringify(file));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const payload = toImportPayload(parsed.data, "client-1");
    expect(payload.client_id).toBe("client-1");
    expect(payload.periods[0]).toMatchObject({
      breakdowns: {
        channels: [{ label: "WhatsApp", value: 30 }],
        services: [{ conversions: 20, label: "Encomendas", spend: "800.00" }],
      },
      conversions: 41.25,
      period_end: "2026-06-30",
      period_start: "2026-06-01",
      spend: "1520.50",
    });
    expect(payload.baseline).toMatchObject({
      period_end: "2026-05-31",
      period_start: "2026-03-01",
      spend: "3000.00",
    });
    expect(payload.report).toMatchObject({
      actions: [{ action: "Campanha por bairro", front: "Anúncios", result: "" }],
      period_end: "2026-06-30",
      template: "local_service",
    });
  });

  it("recusa JSON inválido, versão errada, período desalinhado ou repetido", () => {
    expect(parseReportFile("{")).toEqual({
      issues: ["O conteúdo não é um JSON válido."],
      success: false,
    });
    const wrongVersion = parseReportFile(JSON.stringify({ ...file, schema_version: 2 }));
    expect(wrongVersion.success).toBe(false);

    const misaligned = parseReportFile(
      JSON.stringify({ ...file, periods: [{ ...file.periods[0], start: "2026-06-02" }] }),
    );
    expect(misaligned.success).toBe(false);
    if (!misaligned.success) expect(misaligned.issues[0]).toContain("periods.0.start");

    const repeated = parseReportFile(
      JSON.stringify({ ...file, periods: [file.periods[0], file.periods[0]] }),
    );
    expect(repeated.success).toBe(false);
    if (!repeated.success) expect(repeated.issues.join(" ")).toContain("Período repetido");
  });

  it("recusa dinheiro com mais de duas casas e arquivo vazio", () => {
    const precise = parseReportFile(
      JSON.stringify({ ...file, periods: [{ ...file.periods[0], spend: 10.555 }] }),
    );
    expect(precise.success).toBe(false);
    const empty = parseReportFile(
      JSON.stringify({ ...file, baseline: null, periods: [], report: null }),
    );
    expect(empty.success).toBe(false);
  });

  it("lê de volta detalhes e ações gravados, tolerando formato antigo", () => {
    expect(readBreakdowns(null)).toEqual({ channels: [], products: [], regions: [], services: [] });
    expect(readBreakdowns({ channels: "quebrado" }).channels).toEqual([]);
    expect(readActions([{ action: "x", front: "Site", result: "ok" }])).toHaveLength(1);
    expect(readActions("nada")).toEqual([]);
  });
});

describe("report metrics", () => {
  it("deriva custo por resultado, ROAS e taxa de cliques", () => {
    const metrics = toPeriodMetrics(row("2026-11-01", { revenue: "4800.00" }));
    expect(metrics.costPerResult).toBe(30);
    expect(metrics.roas).toBe(4);
    expect(metrics.ctr).toBe(2);
    expect(toPeriodMetrics(row("2026-11-01", { conversions: 0 })).costPerResult).toBeNull();
  });

  it("formata em pt-BR e dá a cor pela direção da métrica", () => {
    expect(formatMetric("spend", 1520.5)).toMatch(/^R\$\s1\.520,50$/u);
    expect(formatMetric("roas", 4.25)).toBe("4,3x");
    expect(formatMetric("conversions", null)).toBe("—");
    expect(formatVariation(12.4)).toBe("+12%");
    expect(formatVariation(-3.46)).toBe("-3,5%");
    expect(formatVariation(0.2)).toBe("estável");
    expect(variationTone("costPerResult", -10)).toBe("positive");
    expect(variationTone("conversions", -10)).toBe("negative");
    expect(variationTone("spend", 40)).toBe("neutral");
    expect(cardMetrics("ecommerce")[0]).toBe("revenue");
    expect(cardMetrics("local_service")[0]).toBe("conversions");
  });

  it("separa a linha de base e a converte em média mensal", () => {
    const { baseline, series } = splitSeries([
      row("2026-08-01"),
      row("2026-07-01"),
      {
        ...row("2026-04-01", { conversions: 90, spend: "3000" }),
        period_end: "2026-06-30",
        period_kind: "baseline",
      },
    ]);
    expect(series.map((item) => item.start)).toEqual(["2026-07-01", "2026-08-01"]);
    const monthly = monthlyBaseline(baseline);
    expect(monthly?.months).toBe(3);
    expect(monthly?.conversions).toBe(30);
    expect(monthly?.spend).toBe(1000);
    // Razão não muda com a média.
    expect(monthly?.costPerResult).toBeCloseTo(33.33, 2);
  });
});

describe("report suggestions", () => {
  const series = (conversions: number[], spend = 1200) =>
    conversions.map((value, index) =>
      toPeriodMetrics(row(addMonths("2026-06-01", index), { conversions: value, spend })),
    );
  const base = { breakdowns: null, targets: { costPerResult: null, roas: null } } as const;
  const ids = (input: Parameters<typeof reportSuggestions>[0]) =>
    reportSuggestions(input).map((item) => item.id);

  it("aponta melhor mês e mês fraco", () => {
    expect(ids({ ...base, series: series([30, 35, 40, 50]), template: "local_service" })).toContain(
      "best-month",
    );
    expect(ids({ ...base, series: series([40, 40, 40, 25]), template: "local_service" })).toContain(
      "weak-month",
    );
  });

  it("aponta custo subindo três meses seguidos e meta estourada", () => {
    const result = reportSuggestions({
      ...base,
      series: series([60, 50, 40, 30]),
      targets: { costPerResult: 30, roas: null },
      template: "local_service",
    });
    expect(result.map((item) => item.id)).toEqual(
      expect.arrayContaining(["rising-cost", "target-cost"]),
    );
    expect(result.find((item) => item.id === "target-cost")?.tone).toBe("warning");
  });

  it("aponta concentração e falta de números", () => {
    expect(
      ids({
        ...base,
        breakdowns: {
          channels: [],
          products: [],
          regions: [
            { conversions: 30, label: "Centro" },
            { conversions: 10, label: "Mooca" },
          ],
          services: [],
        },
        series: series([40]),
        template: "local_service",
      }),
    ).toContain("concentration-região");
    expect(ids({ ...base, series: [], template: "ecommerce" })).toEqual(["missing-data"]);
  });

  it("é determinística", () => {
    const input = { ...base, series: series([30, 35, 40, 50]), template: "local_service" as const };
    expect(reportSuggestions(input)).toEqual(reportSuggestions(input));
  });
});

describe("report view", () => {
  it("compara com o mês anterior e com antes da gestão, e limita a evolução à gestão", () => {
    const view = buildReportView({
      managementStart: "2026-07-15",
      metrics: [
        row("2026-06-01", { conversions: 10 }),
        row("2026-07-01", { conversions: 20 }),
        row("2026-08-01", { conversions: 30 }),
        row("2026-09-01", { conversions: 45 }),
        {
          ...row("2026-04-01", { conversions: 30 }),
          period_end: "2026-06-30",
          period_kind: "baseline",
        },
      ],
      period: monthPeriod("2026-08-01"),
      targets: { costPerResult: null, roas: null },
      template: "local_service",
    });
    expect(view.current?.conversions).toBe(30);
    expect(view.previous?.conversions).toBe(20);
    expect(view.evolution.map((item) => item.start)).toEqual(["2026-07-01", "2026-08-01"]);
    expect(view.comparisons.map((item) => item.label)).toEqual([
      "vs. mês anterior",
      "vs. antes da gestão",
    ]);
    expect(view.comparisons[1].metrics?.conversions).toBe(10);
  });

  it("sem linha de base compara com o primeiro mês da gestão", () => {
    const view = buildReportView({
      managementStart: null,
      metrics: [row("2026-07-01"), row("2026-08-01")],
      period: monthPeriod("2026-08-01"),
      targets: { costPerResult: null, roas: null },
      template: "local_service",
    });
    expect(view.comparisons.map((item) => item.label)).toEqual(["vs. mês anterior", "vs. 1º mês"]);
  });
});

describe("report forms", () => {
  const settingsForm = (values: Record<string, string>) => {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      anchor: "billing",
      frequency: "monthly",
      leadDays: "1",
      reportKey: "pao-dourado",
      template: "local_service",
      ...values,
    })) {
      form.set(key, value);
    }
    return form;
  };

  it("sugere um código estável a partir do nome", () => {
    expect(suggestReportKey("Dedetizadora São João Ltda.")).toBe("dedetizadora-sao-joao-ltda");
    expect(suggestReportKey("X")).toBe("cliente-x");
  });

  it("liga o lembrete a partir de hoje e preserva a ativação ao editar", () => {
    const first = parseReportSettingsForm(settingsForm({}), null, "2026-12-14");
    expect(first.success && first.data.reminder_active_from).toBe("2026-12-14");

    const edited = parseReportSettingsForm(
      settingsForm({ leadDays: "3" }),
      { activeFrom: "2026-09-01", frequency: "monthly" },
      "2026-12-14",
    );
    expect(edited.success && edited.data.reminder_active_from).toBe("2026-09-01");

    const off = parseReportSettingsForm(
      settingsForm({ frequency: "off" }),
      { activeFrom: "2026-09-01", frequency: "monthly" },
      "2026-12-14",
    );
    expect(off.success && off.data.reminder_active_from).toBeNull();
  });

  it("semanal força o dia da semana e valida código, meta e ROAS", () => {
    const weekly = parseReportSettingsForm(
      settingsForm({ frequency: "weekly", targetRoas: "4,5", weekday: "5" }),
      null,
      "2026-12-14",
    );
    expect(weekly.success && weekly.data).toMatchObject({
      reminder_anchor: "weekday",
      reminder_weekday: 5,
      target_roas: 4.5,
    });
    expect(
      parseReportSettingsForm(settingsForm({ reportKey: "Pão" }), null, "2026-12-14").success,
    ).toBe(false);
    expect(
      parseReportSettingsForm(settingsForm({ leadDays: "16" }), null, "2026-12-14").success,
    ).toBe(false);
    expect(
      parseReportSettingsForm(settingsForm({ targetCostPerResult: "0" }), null, "2026-12-14")
        .success,
    ).toBe(false);
  });

  it("lê ações em listas paralelas e próximos passos por linha", () => {
    const form = new FormData();
    form.append("actionFront", "Site");
    form.append("actionText", "Botão de WhatsApp");
    form.append("actionResult", "Mais contatos");
    form.append("actionFront", "");
    form.append("actionText", "  ");
    form.append("actionResult", "");
    form.set("nextSteps", "- Testar público\n\n• Revisar fotos");
    form.set("highlight", "");
    form.set("template", "ecommerce");
    const parsed = parseReportContentForm(form);
    expect(parsed.success && parsed.data).toEqual({
      actions: [{ action: "Botão de WhatsApp", front: "Site", result: "Mais contatos" }],
      highlight: null,
      next_steps: ["Testar público", "Revisar fotos"],
      template: "ecommerce",
    });
  });

  it("aceita só tokens de período alinhados", () => {
    expect(parsePeriodToken("month.2026-11-01")).toEqual({ kind: "month", start: "2026-11-01" });
    expect(parsePeriodToken("month.2026-11-02")).toBeNull();
    expect(parsePeriodToken("year.2026-01-01")).toBeNull();
    expect(parsePeriodToken(null)).toBeNull();
    expect(recentMonthOptions("2026-01-20", 2)).toEqual(["2025-12-01", "2025-11-01"]);
  });

  it("escolhe o início da gestão pela ordem de prioridade", () => {
    expect(
      managementStart({
        contractStart: "2026-02-01",
        firstMetricsPeriod: "2026-01-01",
        firstPaidOn: "2026-03-01",
        override: null,
      }),
    ).toBe("2026-02-01");
    expect(
      managementStart({
        contractStart: null,
        firstMetricsPeriod: "2026-01-01",
        firstPaidOn: null,
        override: "2025-12-10",
      }),
    ).toBe("2025-12-10");
  });
});

describe("report file examples", () => {
  it("os exemplos publicados em docs/reports continuam válidos", async () => {
    const { readFile } = await import("node:fs/promises");
    for (const name of ["exemplo-servico-local.json", "exemplo-ecommerce.json"]) {
      const text = await readFile(`${process.cwd()}/docs/reports/${name}`, "utf8");
      const parsed = parseReportFile(text);
      expect(parsed.success, name).toBe(true);
    }
  });
});
