import { z } from "zod";

import {
  isAlignedPeriodStart,
  maxCycleStartDay,
  reportPeriodKinds,
  type ReportPeriodKind,
} from "./periods";
import {
  defaultReminderLeadDays,
  fallbackReportDay,
  maxReminderLeadDays,
  reminderFrequencies,
} from "./reminder";
import { highlightSchema, nextStepsSchema, reportActionSchema, reportTemplates } from "./schema";

export const reportKeyPattern = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

/** "Dedetizadora São João Ltda." → "dedetizadora-sao-joao-ltda". Sugestão; o usuário confirma. */
export function suggestReportKey(name: string) {
  const slug = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return reportKeyPattern.test(slug) ? slug : `cliente-${slug || "novo"}`.slice(0, 40);
}

const optionalPositiveDecimal = z
  .string()
  .trim()
  .transform((value) => value.replace(",", "."))
  .refine((value) => value === "" || /^\d{1,3}(\.\d{1,4})?$/.test(value), "Use um número como 4,5")
  .transform((value) => (value === "" ? null : Number(value)))
  .refine((value) => value === null || value > 0, "Use um número maior que zero");

const optionalMoney = z
  .string()
  .trim()
  .refine((value) => value === "" || /^\d{1,13}(\.\d{1,2})?$/.test(value), "Valor inválido")
  .transform((value) => (value === "" ? null : value))
  .refine((value) => value === null || Number(value) > 0, "Use um valor maior que zero");

const reportSettingsSchema = z
  .object({
    anchor: z.enum(["billing", "day_of_month", "weekday"]),
    cycleStartDay: z.union([
      z.literal(""),
      z.coerce
        .number()
        .int("Use um dia de 1 a 28")
        .min(1, "Use um dia de 1 a 28")
        .max(maxCycleStartDay, "Use um dia de 1 a 28"),
    ]),
    dayOfMonth: z.coerce.number().int().min(1).max(31),
    frequency: z.enum(reminderFrequencies),
    leadDays: z.coerce.number().int().min(0).max(maxReminderLeadDays),
    managementStartedOn: z.union([z.literal(""), z.iso.date()]),
    reportKey: z
      .string()
      .trim()
      .regex(reportKeyPattern, "Use de 3 a 40 letras minúsculas, números e hífen"),
    targetCostPerResult: optionalMoney,
    targetRoas: optionalPositiveDecimal,
    template: z.enum(reportTemplates),
    weekday: z.coerce.number().int().min(1).max(7),
  })
  .transform((values) => ({
    ...values,
    // Semanal só combina com dia da semana; mensal nunca usa dia da semana.
    anchor:
      values.frequency === "weekly"
        ? ("weekday" as const)
        : values.anchor === "weekday"
          ? ("billing" as const)
          : values.anchor,
  }));

/**
 * Lê o formulário de configuração. `activeFrom` só muda quando o lembrete é ligado: editar a
 * antecedência não pode trazer de volta períodos antigos já ignorados.
 */
export function parseReportSettingsForm(
  formData: FormData,
  previous: { activeFrom: string | null; frequency: string } | null,
  today: string,
) {
  const text = (field: string, fallback = "") => String(formData.get(field) ?? fallback);
  const parsed = reportSettingsSchema.safeParse({
    anchor: text("anchor", "billing"),
    cycleStartDay: text("cycleStartDay").trim(),
    dayOfMonth: text("dayOfMonth") || String(fallbackReportDay),
    frequency: text("frequency", "off"),
    leadDays: text("leadDays") || String(defaultReminderLeadDays),
    managementStartedOn: text("managementStartedOn"),
    reportKey: text("reportKey"),
    targetCostPerResult: text("targetCostPerResult"),
    targetRoas: text("targetRoas"),
    template: text("template", "local_service"),
    weekday: text("weekday") || "1",
  });
  if (!parsed.success) return { error: parsed.error, success: false as const };
  const values = parsed.data;
  const turnedOn =
    values.frequency !== "off" &&
    (!previous || previous.frequency === "off" || previous.frequency !== values.frequency);
  return {
    data: {
      cycle_start_day: values.cycleStartDay === "" ? null : values.cycleStartDay,
      management_started_on: values.managementStartedOn || null,
      reminder_active_from:
        values.frequency === "off" ? null : turnedOn ? today : (previous?.activeFrom ?? today),
      reminder_anchor: values.anchor,
      reminder_day_of_month: values.dayOfMonth,
      reminder_frequency: values.frequency,
      reminder_lead_days: values.leadDays,
      reminder_weekday: values.weekday,
      report_key: values.reportKey,
      // Duas casas no máximo (validado acima): o número viaja exato até o numeric(15,2).
      target_cost_per_result:
        values.targetCostPerResult === null ? null : Number(values.targetCostPerResult),
      target_roas: values.targetRoas,
      template: values.template,
    },
    success: true as const,
  };
}

/** Ações chegam como listas paralelas (frente, ação, resultado); linhas vazias são ignoradas. */
export function parseReportContentForm(formData: FormData) {
  const fronts = formData.getAll("actionFront").map(String);
  const descriptions = formData.getAll("actionText").map(String);
  const results = formData.getAll("actionResult").map(String);
  const actions = descriptions
    .map((action, index) => ({
      action: action.trim(),
      front: (fronts[index] ?? "").trim() || "Gestão",
      result: (results[index] ?? "").trim(),
    }))
    .filter((item) => item.action);
  const nextSteps = String(formData.get("nextSteps") ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-•*]\s*/, "").trim())
    .filter(Boolean);
  const parsed = z
    .object({
      actions: z.array(reportActionSchema).max(20),
      highlight: highlightSchema,
      nextSteps: nextStepsSchema,
      template: z.enum(reportTemplates),
    })
    .safeParse({
      actions,
      highlight: String(formData.get("highlight") ?? ""),
      nextSteps,
      template: String(formData.get("template") ?? "local_service"),
    });
  if (!parsed.success) return { error: parsed.error, success: false as const };
  return {
    data: {
      actions: parsed.data.actions,
      highlight: parsed.data.highlight || null,
      next_steps: parsed.data.nextSteps,
      template: parsed.data.template,
    },
    success: true as const,
  };
}

const isPeriodKind = (value: string): value is ReportPeriodKind =>
  (reportPeriodKinds as readonly string[]).includes(value);

/** `month.2026-11-01` ou `cycle.2026-11-14` → período válido; qualquer outra coisa é nula. */
export function parsePeriodToken(raw: unknown) {
  if (typeof raw !== "string") return null;
  const [kind, start, ...rest] = raw.split(".");
  if (rest.length || !kind || !isPeriodKind(kind) || !start) return null;
  return isAlignedPeriodStart(kind, start) ? { kind, start } : null;
}

/**
 * Início da gestão: o informado na configuração vence; depois o contrato mais antigo, o primeiro
 * pagamento e, por fim, o primeiro período com números.
 */
export function managementStart(sources: {
  contractStart: string | null;
  firstMetricsPeriod: string | null;
  firstPaidOn: string | null;
  override: string | null;
}) {
  return (
    sources.override ??
    sources.contractStart ??
    sources.firstPaidOn ??
    sources.firstMetricsPeriod ??
    null
  );
}
