import { z } from "zod";

import { addDays } from "@/features/mvp/format";
import type { Json } from "@/types/database.generated";

import { isAlignedPeriodStart, periodFor } from "./periods";

/**
 * Formato do arquivo de relatório (ADR-0038), versão 1. Quem gera o arquivo (o agente que lê o
 * Google Ads, uma planilha, a pessoa) preenche este contrato; a especificação pública e os
 * exemplos estão em `docs/reports/`. Mudança incompatível cria a versão 2 e mantém a 1 aceita.
 */
export const reportSchemaVersion = 1;

/** Arquivo maior que isso não é relatório de até três páginas. */
export const maxReportFileBytes = 256 * 1024;

export const reportTemplates = ["local_service", "ecommerce"] as const;
export type ReportTemplate = (typeof reportTemplates)[number];

export const reportTemplateLabels: Record<ReportTemplate, string> = {
  ecommerce: "E-commerce (vendas e ROAS)",
  local_service: "Serviço local (contatos)",
};

const isoDate = z.iso.date();
const label = z.string().trim().min(1).max(80);

/** Dinheiro chega como número ou texto com ponto; sai como texto com duas casas para o numeric. */
const money = z
  .union([
    z.number(),
    z
      .string()
      .trim()
      .regex(/^\d{1,13}(\.\d{1,2})?$/),
  ])
  .transform((value) => Number(value))
  .refine((value) => Number.isFinite(value) && value >= 0 && value < 1e13, "Valor inválido")
  .refine((value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6, "Use até 2 casas")
  .transform((value) => (Math.round(value * 100) / 100).toFixed(2));

const count = z.number().int().min(0).max(1e12);
/** Conversões do Google Ads podem ser fracionadas (atribuição); até quatro casas. */
const conversions = z
  .number()
  .min(0)
  .max(1e8)
  .transform((value) => Math.round(value * 10_000) / 10_000);

const breakdownItem = z.object({
  conversions: conversions.optional(),
  label,
  revenue: money.optional(),
  spend: money.optional(),
});

const channelItem = z.object({ label, value: count });

const periodSchema = z
  .object({
    channels: z.array(channelItem).max(10).optional(),
    clicks: count.nullable().optional(),
    conversions: conversions.nullable().optional(),
    impressions: count.nullable().optional(),
    kind: z.enum(["month", "week"]),
    revenue: money.nullable().optional(),
    spend: money.nullable().optional(),
    start: isoDate,
    top_products: z.array(breakdownItem).max(10).optional(),
    top_regions: z.array(breakdownItem).max(10).optional(),
    top_services: z.array(breakdownItem).max(10).optional(),
  })
  .refine((period) => isAlignedPeriodStart(period.kind, period.start), {
    message: "O mês começa no dia 1 e a semana na segunda-feira.",
    path: ["start"],
  });

const baselineSchema = z
  .object({
    clicks: count.nullable().optional(),
    conversions: conversions.nullable().optional(),
    end: isoDate,
    impressions: count.nullable().optional(),
    revenue: money.nullable().optional(),
    spend: money.nullable().optional(),
    start: isoDate,
  })
  .refine((baseline) => baseline.end >= baseline.start, {
    message: "O fim da linha de base não pode ser antes do início.",
    path: ["end"],
  });

export const reportActionSchema = z.object({
  action: z.string().trim().min(1).max(300),
  front: z.string().trim().min(1).max(60),
  result: z.string().trim().max(300).optional().default(""),
});
export type ReportAction = z.infer<typeof reportActionSchema>;

export const reportActionsSchema = z.array(reportActionSchema).max(20);
export const nextStepsSchema = z.array(z.string().trim().min(1).max(300)).max(10);
export const highlightSchema = z.string().trim().max(1200);

const reportContentSchema = z.object({
  actions: reportActionsSchema.optional().default([]),
  highlight: highlightSchema.optional().default(""),
  next_steps: nextStepsSchema.optional().default([]),
  period: z
    .object({ kind: z.enum(["month", "week"]), start: isoDate })
    .refine((period) => isAlignedPeriodStart(period.kind, period.start), {
      message: "O mês começa no dia 1 e a semana na segunda-feira.",
      path: ["start"],
    }),
});

export const reportFileSchema = z
  .object({
    baseline: baselineSchema.nullable().optional(),
    client_key: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, "Código do cliente inválido"),
    currency: z.literal("BRL").optional().default("BRL"),
    periods: z.array(periodSchema).max(36),
    report: reportContentSchema.nullable().optional(),
    schema_version: z.literal(reportSchemaVersion),
    template: z.enum(reportTemplates),
  })
  .superRefine((file, context) => {
    const seen = new Set<string>();
    file.periods.forEach((period, index) => {
      const key = `${period.kind}:${period.start}`;
      if (seen.has(key)) {
        context.addIssue({
          code: "custom",
          message: "Período repetido no arquivo.",
          path: ["periods", index, "start"],
        });
      }
      seen.add(key);
    });
    if (!file.periods.length && !file.report && !file.baseline) {
      context.addIssue({ code: "custom", message: "O arquivo não traz nenhum dado.", path: [] });
    }
  });

export type ReportFile = z.infer<typeof reportFileSchema>;
type FilePeriod = ReportFile["periods"][number];

/** Mensagens curtas, com o caminho do campo, para a prévia mostrar onde está o problema. */
export function describeReportFileIssues(error: z.ZodError) {
  return error.issues.slice(0, 8).map((issue) => {
    const path = issue.path.join(".");
    return path ? `${path}: ${issue.message}` : issue.message;
  });
}

/** Lê o texto colado ou enviado. JSON inválido vira mensagem, não exceção. */
export function parseReportFile(text: string) {
  if (new TextEncoder().encode(text).length > maxReportFileBytes) {
    return { issues: ["O arquivo passa de 256 KB."], success: false as const };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return { issues: ["O conteúdo não é um JSON válido."], success: false as const };
  }
  const parsed = reportFileSchema.safeParse(raw);
  if (!parsed.success) {
    return { issues: describeReportFileIssues(parsed.error), success: false as const };
  }
  return { data: parsed.data, success: true as const };
}

function breakdowns(period: FilePeriod) {
  const value: { [key: string]: Json | undefined } = {};
  if (period.channels?.length) value.channels = period.channels;
  if (period.top_services?.length) value.services = period.top_services;
  if (period.top_regions?.length) value.regions = period.top_regions;
  if (period.top_products?.length) value.products = period.top_products;
  return value;
}

/** Payload de `import_client_report`: datas completas, dinheiro em texto e nomes do banco. */
export function toImportPayload(file: ReportFile, clientId: string) {
  return {
    baseline: file.baseline
      ? {
          clicks: file.baseline.clicks ?? null,
          conversions: file.baseline.conversions ?? null,
          impressions: file.baseline.impressions ?? null,
          period_end: file.baseline.end,
          period_start: file.baseline.start,
          revenue: file.baseline.revenue ?? null,
          spend: file.baseline.spend ?? null,
        }
      : null,
    client_id: clientId,
    periods: file.periods.map((period) => {
      const range = periodFor(period.kind, period.start);
      return {
        breakdowns: breakdowns(period),
        clicks: period.clicks ?? null,
        conversions: period.conversions ?? null,
        impressions: period.impressions ?? null,
        period_end: range.end,
        period_kind: period.kind,
        period_start: range.start,
        revenue: period.revenue ?? null,
        spend: period.spend ?? null,
      };
    }),
    report: file.report
      ? {
          actions: file.report.actions,
          highlight: file.report.highlight,
          next_steps: file.report.next_steps,
          period_end:
            file.report.period.kind === "month"
              ? periodFor("month", file.report.period.start).end
              : addDays(file.report.period.start, 6),
          period_kind: file.report.period.kind,
          period_start: file.report.period.start,
          template: file.template,
        }
      : null,
  };
}

/** Detalhes gravados em `breakdowns`, lidos de volta com tolerância a dado antigo ou parcial. */
const storedBreakdownsSchema = z.object({
  channels: z.array(z.object({ label: z.string(), value: z.number() })).catch([]),
  products: z
    .array(
      z.object({
        conversions: z.number().optional(),
        label: z.string(),
        revenue: z.union([z.string(), z.number()]).optional(),
        spend: z.union([z.string(), z.number()]).optional(),
      }),
    )
    .catch([]),
  regions: z
    .array(
      z.object({
        conversions: z.number().optional(),
        label: z.string(),
        spend: z.union([z.string(), z.number()]).optional(),
      }),
    )
    .catch([]),
  services: z
    .array(
      z.object({
        conversions: z.number().optional(),
        label: z.string(),
        spend: z.union([z.string(), z.number()]).optional(),
      }),
    )
    .catch([]),
});
export type StoredBreakdowns = z.infer<typeof storedBreakdownsSchema>;

export function readBreakdowns(value: unknown): StoredBreakdowns {
  const source = value && typeof value === "object" ? value : {};
  return storedBreakdownsSchema.parse({
    channels: [],
    products: [],
    regions: [],
    services: [],
    ...source,
  });
}

export function readActions(value: unknown): ReportAction[] {
  const parsed = reportActionsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

export function readNextSteps(value: unknown): string[] {
  const parsed = nextStepsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}
