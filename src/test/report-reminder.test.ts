import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  allServicesPaused,
  billingAnchorFor,
  describeReminder,
  dueReportReminders,
  fallbackReportDay,
  type BillingAnchor,
  type ReportReminderSettings,
} from "@/features/reports/reminder";
import { loadReportReminderItems, reportPeriodHref } from "@/features/reports/reminder-items";
import { createDemoClient } from "@/lib/demo/client";
import { buildDemoDataset, demoWorkspaceId } from "@/lib/demo/dataset";

const monthly: ReportReminderSettings = {
  activeFrom: "2026-09-01",
  anchor: "billing",
  dayOfMonth: null,
  frequency: "monthly",
  leadDays: 1,
  weekday: null,
};
const noBilling: BillingAnchor = { billingDay: null, dueDates: [] };
const none = new Set<string>();

describe("report reminder", () => {
  it("lembra do mês anterior um dia antes do vencimento do mês de envio", () => {
    const billing: BillingAnchor = { billingDay: 10, dueDates: ["2026-11-10", "2026-12-10"] };
    const due = dueReportReminders(monthly, billing, "2026-12-08", none);
    expect(due.map((item) => item.period.start)).toEqual(["2026-10-01", "2026-11-01"]);
    const november = due[1];
    expect(november.period.end).toBe("2026-11-30");
    expect(november.anchorOn).toBe("2026-12-10");
    expect(november.sendOn).toBe("2026-12-09");
    expect(november.usedFallback).toBe(false);
    // O de outubro foi ancorado no vencimento de novembro.
    expect(due[0].sendOn).toBe("2026-11-09");
  });

  it("some quando o período foi marcado como enviado", () => {
    const due = dueReportReminders(monthly, noBilling, "2026-12-08", new Set(["2026-11-01"]));
    expect(due.map((item) => item.period.start)).toEqual(["2026-10-01"]);
  });

  it("usa o dia da série, limitado ao fim do mês, quando o mês não tem cobrança", () => {
    const due = dueReportReminders(
      { ...monthly, activeFrom: "2027-02-01" },
      { billingDay: 31, dueDates: [] },
      "2027-03-20",
      none,
    );
    const january = due.find((item) => item.period.start === "2027-01-01");
    expect(january?.anchorOn).toBe("2027-02-28");
    expect(january?.sendOn).toBe("2027-02-27");
  });

  it("sem cobrança recorrente cai no dia fixo e avisa", () => {
    const [, november] = dueReportReminders(monthly, noBilling, "2026-12-08", none);
    expect(november.anchorOn).toBe(`2026-12-0${fallbackReportDay}`);
    expect(november.usedFallback).toBe(true);
    expect(describeReminder(monthly, noBilling)).toContain("Sem cobrança recorrente");
  });

  it("dia fixo do mês ignora as cobranças", () => {
    const settings = { ...monthly, anchor: "day_of_month" as const, dayOfMonth: 3, leadDays: 0 };
    const [, november] = dueReportReminders(
      settings,
      { billingDay: 20, dueDates: ["2026-12-20"] },
      "2026-12-08",
      none,
    );
    expect(november.sendOn).toBe("2026-12-03");
    expect(describeReminder(settings, noBilling)).toBe("Todo mês, no dia 3, sobre o mês anterior.");
  });

  it("não cobra períodos de antes da ativação, exceto o imediatamente anterior", () => {
    const due = dueReportReminders(
      { ...monthly, activeFrom: "2026-12-02" },
      noBilling,
      "2026-12-08",
      none,
    );
    expect(due.map((item) => item.period.start)).toEqual(["2026-11-01"]);
  });

  it("desligado ou sem data de ativação não gera nada", () => {
    expect(
      dueReportReminders({ ...monthly, frequency: "off" }, noBilling, "2026-12-08", none),
    ).toEqual([]);
    expect(
      dueReportReminders({ ...monthly, activeFrom: null }, noBilling, "2026-12-08", none),
    ).toEqual([]);
  });

  it("semanal ancora no dia da semana seguinte à semana do relatório", () => {
    const settings: ReportReminderSettings = {
      ...monthly,
      activeFrom: "2026-11-01",
      anchor: "weekday",
      frequency: "weekly",
      weekday: 2,
    };
    // 2026-12-09 é quarta-feira; semanas encerradas: 23/11 e 30/11.
    const due = dueReportReminders(settings, noBilling, "2026-12-09", none);
    expect(due.map((item) => [item.period.start, item.period.end])).toEqual([
      ["2026-11-23", "2026-11-29"],
      ["2026-11-30", "2026-12-06"],
    ]);
    expect(due[1].anchorOn).toBe("2026-12-08");
    expect(due[1].sendOn).toBe("2026-12-07");
    expect(describeReminder(settings, noBilling)).toBe(
      "Toda semana, 1 dia antes da terça-feira, sobre a semana anterior.",
    );
    expect(describeReminder({ ...settings, leadDays: 0, weekday: 6 }, noBilling)).toBe(
      "Toda semana, no sábado, sobre a semana anterior.",
    );
  });

  it("âncora de cobrança só considera serviços recorrentes ativos e cobranças válidas", () => {
    const anchor = billingAnchorFor(
      [
        { billing_type: "recurring", id: "a", next_due_date: "2027-01-15", status: "active" },
        { billing_type: "single", id: "b", next_due_date: "2026-12-02", status: "active" },
      ],
      [
        { billing_day: 15, client_service_id: "a", due_date: "2026-12-15", status: "pending" },
        { billing_day: null, client_service_id: "a", due_date: "2026-11-20", status: "cancelled" },
        { billing_day: null, client_service_id: "b", due_date: "2026-12-02", status: "pending" },
      ],
    );
    expect(anchor).toEqual({ billingDay: 15, dueDates: ["2026-12-15"] });
    expect(
      billingAnchorFor(
        [{ billing_type: "single", id: "b", next_due_date: null, status: "active" }],
        [],
      ),
    ).toEqual({ billingDay: null, dueDates: [] });
  });

  it("cliente com todos os serviços pausados está em pausa", () => {
    expect(allServicesPaused([{ status: "paused" }, { status: "ended" }])).toBe(true);
    expect(allServicesPaused([{ status: "paused" }, { status: "active" }])).toBe(false);
    expect(allServicesPaused([])).toBe(false);
  });
});

describe("report reminder items", () => {
  const today = "2026-12-14";

  function demoContext(mutate?: (data: ReturnType<typeof buildDemoDataset>) => void) {
    const data = buildDemoDataset(today);
    mutate?.(data);
    return {
      context: {
        supabase: createDemoClient(data),
        workspaceId: demoWorkspaceId,
        workspaceTimezone: "America/Sao_Paulo",
      } as never,
      data,
    };
  }

  it("leva o relatório pendente para a Central de atenção com link para o rascunho", async () => {
    const { context, data } = demoContext();
    const items = await loadReportReminderItems(context, today, "2027-01-13");
    const draft = data.client_reports.find((report) => report.status === "draft")!;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      clientId: draft.client_id,
      href: `/relatorios/${draft.id}`,
      id: `report-${draft.client_id}-${draft.period_start}`,
      source: "report",
    });
    expect(items[0].meta).toContain("rascunho iniciado");
  });

  it("some quando o relatório do período é marcado como enviado", async () => {
    const { context } = demoContext((data) => {
      for (const report of data.client_reports) {
        report.status = "sent";
        report.sent_on = today;
      }
    });
    expect(await loadReportReminderItems(context, today, "2027-01-13")).toEqual([]);
  });

  it("cliente pausado ou inativo não gera lembrete", async () => {
    const paused = demoContext((data) => {
      const clientId = data.client_report_settings[0].client_id;
      for (const service of data.client_services) {
        if (service.client_id === clientId) service.status = "paused";
      }
    });
    expect(await loadReportReminderItems(paused.context, today, "2027-01-13")).toEqual([]);

    const inactive = demoContext((data) => {
      const clientId = data.client_report_settings[0].client_id;
      const client = data.clients.find((row) => row.id === clientId)!;
      client.commercial_status = "inactive";
    });
    expect(await loadReportReminderItems(inactive.context, today, "2027-01-13")).toEqual([]);
  });

  it("monta o link de criação quando o relatório ainda não existe", () => {
    expect(reportPeriodHref("c1", { kind: "month", start: "2026-11-01" })).toBe(
      "/relatorios?cliente=c1&periodo=month.2026-11-01#novo-relatorio",
    );
    expect(reportPeriodHref("c1", { kind: "month", start: "2026-11-01" }, "r1")).toBe(
      "/relatorios/r1",
    );
  });
});
