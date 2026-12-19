import { describe, expect, it } from "vitest";

import { activityHref, activityTone, groupActivityByDay } from "@/features/mvp/activity";
import { dayLabel } from "@/features/mvp/format";

describe("histórico de atividades", () => {
  it("agrupa pelo dia da empresa, não pelo dia em UTC", () => {
    const days = groupActivityByDay(
      [{ occurred_at: "2026-12-19T01:30:00Z" }, { occurred_at: "2026-12-18T15:00:00Z" }],
      "America/Sao_Paulo",
    );
    expect(days.map((day) => [day.date, day.events.length])).toEqual([["2026-12-18", 2]]);
  });

  it("dá cor pela ação, com ou sem o tipo na frente", () => {
    expect(activityTone("charge.paid")).toBe("positive");
    expect(activityTone("expense.auto_paid")).toBe("positive");
    expect(activityTone("cancelled")).toBe("negative");
    expect(activityTone("client.created")).toBe("brand");
    expect(activityTone("charge.delay_explained")).toBe("neutral");
  });

  it("só aponta para registro que ainda existe", () => {
    const event = { client_id: "c1", entity_id: "e1", entity_type: "charge" };
    expect(activityHref(event, new Set())).toBeNull();
    expect(activityHref(event, new Set(["e1"]))).toBe("/cobrancas?focus=e1");
    expect(activityHref({ ...event, entity_type: "client_service" }, new Set(["e1"]))).toBe(
      "/clientes/c1?focus=service-e1#servicos",
    );
  });

  it("chama os dias próximos pelo nome", () => {
    expect(dayLabel("2026-12-19", "2026-12-19")).toBe("Hoje");
    expect(dayLabel("2026-12-18", "2026-12-19")).toBe("Ontem");
    expect(dayLabel("2026-12-17", "2026-12-19")).toBe("17/12/2026 · quinta-feira");
  });
});
