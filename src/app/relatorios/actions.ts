"use server";

import { createHash, randomUUID } from "node:crypto";

import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { inspectFiscalDocument } from "@/features/documents/fiscal-document";
import { formatDatePtBr, isoDateInTimeZone } from "@/features/mvp/format";
import { databaseErrorMessage, formErrors } from "@/features/mvp/messages";
import {
  parsePeriodToken,
  parseReportContentForm,
  parseReportSettingsForm,
} from "@/features/reports/forms";
import { periodFor, periodLabel, periodTitle } from "@/features/reports/periods";
import {
  cycleMismatch,
  maxReportFileBytes,
  parseReportFile,
  reportTemplateLabels,
  toImportPayload,
} from "@/features/reports/schema";
import { undoToken } from "@/features/undo/token";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { actionError, rejectSubmission, type ActionState } from "@/lib/forms/action-state";

const identifierSchema = z.string().uuid();
const bucketName = "workspace-documents";

type Context = Awaited<ReturnType<typeof requireWorkspaceContext>>;

function revalidateReportSurfaces(clientId: string, reportId?: string) {
  revalidatePath("/relatorios");
  revalidatePath("/alertas");
  revalidatePath("/dashboard");
  revalidatePath(`/clientes/${clientId}`);
  revalidatePath(`/clientes/${clientId}/relatorios`);
  if (reportId) revalidatePath(`/relatorios/${reportId}`);
}

function reportRedirect(reportId: string, status: string, extra = ""): never {
  redirect(`/relatorios/${reportId}?status=${status}${extra}` as Route);
}

// ---------------------------------------------------------------------------------------------
// Importação do arquivo do relatório: prévia sem gravar, depois confirmação.
// ---------------------------------------------------------------------------------------------

export type ReportImportPreview = {
  baseline: string | null;
  clientId: string;
  clientName: string;
  /** O JSON validado, devolvido para a confirmação reenviar exatamente o que foi revisado. */
  payload: string;
  periods: {
    conversions: number | null;
    exists: boolean;
    label: string;
    spend: string | null;
  }[];
  report: { label: string; locked: boolean } | null;
  template: string;
  warnings: string[];
};

export type ReportImportState = {
  issues?: string[];
  message?: string;
  preview?: ReportImportPreview;
  status: "error" | "idle" | "preview";
  /** Texto colado, devolvido na recusa para o campo não voltar vazio. */
  text?: string;
};

async function readImportText(formData: FormData) {
  const file = formData.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > maxReportFileBytes) return { error: "O arquivo passa de 256 KB." };
    if (!/\.json$/i.test(file.name)) return { error: "Envie um arquivo .json." };
    return { text: await file.text() };
  }
  const text = String(formData.get("payload") ?? "").trim();
  if (!text) return { error: "Cole o conteúdo do arquivo ou escolha um arquivo .json." };
  return { text };
}

async function findClientByKey(context: Context, key: string) {
  const { data } = await context.supabase
    .from("client_report_settings")
    .select("client_id, template, cycle_start_day, clients(name, archived_at)")
    .eq("workspace_id", context.workspaceId)
    .eq("report_key", key)
    .maybeSingle();
  return data;
}

/** Valida e mostra o que vai ser gravado, sem gravar nada. */
export async function previewReportImport(
  _state: ReportImportState,
  formData: FormData,
): Promise<ReportImportState> {
  const pasted = String(formData.get("payload") ?? "");
  const input = await readImportText(formData);
  if ("error" in input) return { message: input.error, status: "error", text: pasted };
  const parsed = parseReportFile(input.text);
  if (!parsed.success) {
    return {
      issues: parsed.issues,
      message: "O arquivo não segue o formato do relatório.",
      status: "error",
      text: pasted,
    };
  }
  const file = parsed.data;
  const context = await requireWorkspaceContext();
  const target = await findClientByKey(context, file.client_key);
  if (!target) {
    return {
      message: `Nenhum cliente usa o código “${file.client_key}”. Defina o código na página de resultados do cliente.`,
      status: "error",
      text: pasted,
    };
  }

  const mismatch = cycleMismatch(file, target.cycle_start_day);
  if (mismatch) return { message: mismatch, status: "error", text: pasted };

  const starts = file.periods.map((period) => period.start);
  const [{ data: existingMetrics }, { data: existingReport }] = await Promise.all([
    starts.length
      ? context.supabase
          .from("client_report_metrics")
          .select("period_kind, period_start")
          .eq("workspace_id", context.workspaceId)
          .eq("client_id", target.client_id)
          .in("period_start", starts)
      : Promise.resolve({ data: [] as { period_kind: string; period_start: string }[] }),
    file.report
      ? context.supabase
          .from("client_reports")
          .select("status")
          .eq("workspace_id", context.workspaceId)
          .eq("client_id", target.client_id)
          .eq("period_kind", file.report.period.kind)
          .eq("period_start", file.report.period.start)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const existing = new Set(
    (existingMetrics ?? []).map((row) => `${row.period_kind}:${row.period_start}`),
  );

  const warnings: string[] = [];
  if (target.clients?.archived_at) warnings.push("O cliente está arquivado.");
  if (target.template !== file.template) {
    warnings.push(
      `O arquivo usa o modelo ${reportTemplateLabels[file.template]}, diferente do configurado no cliente.`,
    );
  }
  const updated = file.periods.filter((period) => existing.has(`${period.kind}:${period.start}`));
  if (updated.length) {
    warnings.push(
      `${updated.length} ${updated.length === 1 ? "período já tem números e será atualizado" : "períodos já têm números e serão atualizados"}.`,
    );
  }
  const locked = existingReport?.status === "sent";
  if (locked) {
    warnings.push("O relatório do período já foi enviado: os textos dele não serão alterados.");
  }

  return {
    preview: {
      baseline: file.baseline
        ? `${formatDatePtBr(file.baseline.start)} a ${formatDatePtBr(file.baseline.end)}`
        : null,
      clientId: target.client_id,
      clientName: target.clients?.name ?? "Cliente",
      payload: input.text,
      periods: file.periods.map((period) => ({
        conversions: period.conversions ?? null,
        exists: existing.has(`${period.kind}:${period.start}`),
        label: periodTitle(periodFor(period.kind, period.start)),
        spend: period.spend ?? null,
      })),
      report: file.report
        ? {
            label: periodLabel(periodFor(file.report.period.kind, file.report.period.start)),
            locked,
          }
        : null,
      template: reportTemplateLabels[file.template],
      warnings,
    },
    status: "preview",
  };
}

/** Grava o arquivo revisado de uma vez (`import_client_report`): tudo ou nada. */
export async function confirmReportImport(
  _state: ReportImportState,
  formData: FormData,
): Promise<ReportImportState> {
  const parsed = parseReportFile(String(formData.get("payload") ?? ""));
  if (!parsed.success) {
    return { issues: parsed.issues, message: "Gere a prévia de novo.", status: "error" };
  }
  const context = await requireWorkspaceContext();
  const target = await findClientByKey(context, parsed.data.client_key);
  if (!target)
    return { message: "Cliente não encontrado. Gere a prévia de novo.", status: "error" };

  const { data, error } = await context.supabase.rpc("import_client_report", {
    p_payload: toImportPayload(parsed.data, target.client_id),
  });
  if (error) return { message: databaseErrorMessage(error), status: "error" };
  const result = z
    .object({ report_id: z.string().uuid().nullable(), report_locked: z.boolean() })
    .safeParse(data);
  revalidateReportSurfaces(target.client_id, result.data?.report_id ?? undefined);
  if (result.success && result.data.report_id) {
    reportRedirect(
      result.data.report_id,
      result.data.report_locked ? "imported-locked" : "imported",
    );
  }
  redirect(`/clientes/${target.client_id}/relatorios?status=imported` as Route);
}

// ---------------------------------------------------------------------------------------------
// Relatório: criar, editar textos, mudar situação, anexar PDF, excluir rascunho.
// ---------------------------------------------------------------------------------------------

/** Abre o relatório do período; se ainda não existe, cria o rascunho. */
export async function openReportForPeriod(formData: FormData) {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  const period = parsePeriodToken(formData.get("period"));
  if (!clientId.success || !period) redirect("/relatorios?status=invalid" as Route);
  const context = await requireWorkspaceContext();
  const range = periodFor(period.kind, period.start);
  const { data: existing } = await context.supabase
    .from("client_reports")
    .select("id")
    .eq("workspace_id", context.workspaceId)
    .eq("client_id", clientId.data)
    .eq("period_kind", range.kind)
    .eq("period_start", range.start)
    .maybeSingle();
  if (existing) redirect(`/relatorios/${existing.id}` as Route);

  // Relatório sem números seria uma folha vazia para o cliente: o seletor nem oferece o mês,
  // e o servidor recusa se alguém montar o pedido à mão.
  const { data: metrics } = await context.supabase
    .from("client_report_metrics")
    .select("id")
    .eq("workspace_id", context.workspaceId)
    .eq("client_id", clientId.data)
    .eq("period_kind", range.kind)
    .eq("period_start", range.start)
    .maybeSingle();
  if (!metrics) {
    redirect(
      `/relatorios?status=no-data&cliente=${clientId.data}&periodo=${range.kind}.${range.start}#novo-relatorio` as Route,
    );
  }

  const { data: settings } = await context.supabase
    .from("client_report_settings")
    .select("template")
    .eq("workspace_id", context.workspaceId)
    .eq("client_id", clientId.data)
    .maybeSingle();
  const { data: created, error } = await context.supabase
    .from("client_reports")
    .insert({
      client_id: clientId.data,
      period_end: range.end,
      period_kind: range.kind,
      period_start: range.start,
      template: settings?.template ?? "local_service",
      workspace_id: context.workspaceId,
    })
    .select("id")
    .single();
  if (error || !created) redirect("/relatorios?status=create-error" as Route);
  revalidateReportSurfaces(clientId.data, created.id);
  reportRedirect(created.id, "created");
}

const contentLabels = { highlight: "Destaque do mês", nextSteps: "Próximos passos" };

export async function saveReportContent(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const reportId = identifierSchema.safeParse(formData.get("reportId"));
  if (!reportId.success) return actionError("Relatório não identificado. Recarregue a página.");
  const values = parseReportContentForm(formData);
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, contentLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const context = await requireWorkspaceContext();
  // Enviado é o que o cliente recebeu: para mudar o texto, volte para revisado antes.
  const { data, error } = await context.supabase
    .from("client_reports")
    .update(values.data)
    .eq("id", reportId.data)
    .eq("workspace_id", context.workspaceId)
    .neq("status", "sent")
    .select("id, client_id")
    .maybeSingle();
  if (error) return rejectSubmission(formData, databaseErrorMessage(error));
  if (!data) {
    return rejectSubmission(
      formData,
      "O relatório já foi enviado. Volte para revisado para editar o texto.",
    );
  }
  revalidateReportSurfaces(data.client_id, data.id);
  reportRedirect(data.id, "saved");
}

const statusSchema = z.enum(["draft", "reviewed", "sent"]);

export async function setReportStatus(formData: FormData) {
  const reportId = identifierSchema.safeParse(formData.get("reportId"));
  const status = statusSchema.safeParse(formData.get("status"));
  if (!reportId.success || !status.success) redirect("/relatorios?status=invalid" as Route);
  const context = await requireWorkspaceContext();
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const sentOnRaw = String(formData.get("sentOn") ?? "");
  const sentOnValid = z.iso.date().safeParse(sentOnRaw).success;
  // Data ausente ou ilegível não vira "hoje" em silêncio: o envio fica na data que a pessoa escolheu.
  if (status.data === "sent" && !sentOnValid) reportRedirect(reportId.data, "sent-invalid");
  const sentOn = sentOnValid ? sentOnRaw : today;
  if (status.data === "sent" && sentOn > today) {
    reportRedirect(reportId.data, "sent-future");
  }
  const { data, error } = await context.supabase
    .from("client_reports")
    .update({ sent_on: status.data === "sent" ? sentOn : null, status: status.data })
    .eq("id", reportId.data)
    .eq("workspace_id", context.workspaceId)
    .select("id, client_id")
    .maybeSingle();
  if (error || !data) reportRedirect(reportId.data, "status-error");
  revalidateReportSurfaces(data.client_id, data.id);
  if (status.data === "sent") {
    reportRedirect(data.id, "sent", `&undo=${undoToken("report", data.id)}`);
  }
  reportRedirect(data.id, status.data === "reviewed" ? "reviewed" : "draft");
}

async function nextDocumentVersion(context: Context, reportId: string) {
  const { data } = await context.supabase
    .from("client_report_documents")
    .select("version")
    .eq("workspace_id", context.workspaceId)
    .eq("report_id", reportId)
    .order("version", { ascending: false })
    .limit(1);
  return (data?.[0]?.version ?? 0) + 1;
}

/**
 * Anexa o PDF final como nova versão. A anterior continua guardada; a mais nova é a vigente.
 * Só PDF: o bucket é privado e nada é servido inline no domínio do sistema.
 */
export async function uploadReportDocument(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const reportId = identifierSchema.safeParse(formData.get("reportId"));
  if (!reportId.success) return actionError("Relatório não identificado. Recarregue a página.");
  const file = formData.get("document");
  if (!(file instanceof File) || file.size === 0) {
    return actionError("Escolha o PDF do relatório.", { document: "Escolha o PDF do relatório." });
  }
  const inspection = await inspectFiscalDocument(file);
  if (!inspection.ok || inspection.extension !== "pdf") {
    const message =
      inspection.ok || inspection.code !== "size"
        ? "Envie o relatório em PDF."
        : "O PDF ultrapassa o limite de 4 MB.";
    return actionError(message, { document: message });
  }

  const context = await requireWorkspaceContext();
  const { data: report } = await context.supabase
    .from("client_reports")
    .select("id, client_id")
    .eq("id", reportId.data)
    .eq("workspace_id", context.workspaceId)
    .maybeSingle();
  if (!report) return actionError("Relatório não encontrado. Recarregue a página.");

  const bytes = Buffer.from(await file.arrayBuffer());
  let version = await nextDocumentVersion(context, report.id);
  const objectPath = `${context.workspaceId}/reports/${report.id}/${randomUUID()}/relatorio-v${version}.pdf`;
  const bucket = context.supabase.storage.from(bucketName);
  const { error: uploadError } = await bucket.upload(objectPath, bytes, {
    cacheControl: "3600",
    contentType: "application/pdf",
    upsert: false,
  });
  if (uploadError) return actionError("Não foi possível enviar o PDF. Tente de novo.");
  // Outro envio (o agente pela API, ou um clique duplo) pode ter levado a mesma versão entre a
  // leitura e a gravação: a unicidade recusa e a versão é recalculada, em vez de perder o PDF.
  const checksum = createHash("sha256").update(bytes).digest("hex");
  let error: { code?: string } | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) version = await nextDocumentVersion(context, report.id);
    ({ error } = await context.supabase.from("client_report_documents").insert({
      checksum_sha256: checksum,
      object_path: objectPath,
      report_id: report.id,
      size_bytes: file.size,
      version,
      workspace_id: context.workspaceId,
    }));
    if (error?.code !== "23505") break;
  }
  if (error) {
    await bucket.remove([objectPath]);
    return actionError("Não foi possível registrar o PDF. Tente de novo.");
  }
  revalidateReportSurfaces(report.client_id, report.id);
  reportRedirect(report.id, version > 1 ? "document-version" : "document-attached");
}

/** Link assinado de 5 minutos, sempre como download, gerado na hora e nunca guardado. */
export async function downloadReportDocument(formData: FormData) {
  const reportId = identifierSchema.safeParse(formData.get("reportId"));
  const documentId = identifierSchema.safeParse(formData.get("documentId"));
  if (!reportId.success || !documentId.success) redirect("/relatorios?status=invalid" as Route);
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: document } = await supabase
    .from("client_report_documents")
    .select("object_path")
    .eq("id", documentId.data)
    .eq("report_id", reportId.data)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!document) reportRedirect(reportId.data, "document-missing");
  const { data, error } = await supabase.storage
    .from(bucketName)
    .createSignedUrl(document.object_path, 300, { download: true });
  if (error || !data?.signedUrl) reportRedirect(reportId.data, "document-missing");
  redirect(data.signedUrl as Route);
}

/** Exclusão definitiva, só de relatório não enviado: some com os PDFs dele. */
export async function deleteReport(formData: FormData) {
  const reportId = identifierSchema.safeParse(formData.get("reportId"));
  if (!reportId.success) redirect("/relatorios?status=invalid" as Route);
  const context = await requireWorkspaceContext();
  const { data: report } = await context.supabase
    .from("client_reports")
    .select("id, client_id, status, client_report_documents(object_path)")
    .eq("id", reportId.data)
    .eq("workspace_id", context.workspaceId)
    .maybeSingle();
  if (!report) redirect("/relatorios?status=invalid" as Route);
  if (report.status === "sent") reportRedirect(report.id, "delete-sent");
  const { data: deleted, error } = await context.supabase
    .from("client_reports")
    .delete()
    .eq("id", report.id)
    .eq("workspace_id", context.workspaceId)
    .neq("status", "sent")
    .select("id");
  if (error || !deleted?.length) reportRedirect(report.id, "delete-error");
  const paths = (report.client_report_documents ?? []).map((document) => document.object_path);
  if (paths.length) await context.supabase.storage.from(bucketName).remove(paths);
  revalidateReportSurfaces(report.client_id);
  redirect(`/relatorios?status=deleted` as Route);
}

// ---------------------------------------------------------------------------------------------
// Configuração do cliente: código, modelo, metas e lembrete.
// ---------------------------------------------------------------------------------------------

const settingsLabels = {
  cycleStartDay: "Dia do ciclo",
  dayOfMonth: "Dia do mês",
  leadDays: "Antecedência",
  managementStartedOn: "Início da gestão",
  reportKey: "Código do cliente",
  targetCostPerResult: "Meta de custo por resultado",
  targetRoas: "Meta de ROAS",
  weekday: "Dia da semana",
};

export async function saveReportSettings(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const clientId = identifierSchema.safeParse(formData.get("clientId"));
  if (!clientId.success) return actionError("Cliente não identificado. Recarregue a página.");
  const context = await requireWorkspaceContext();
  const { data: client } = await context.supabase
    .from("clients")
    .select("id")
    .eq("id", clientId.data)
    .eq("workspace_id", context.workspaceId)
    .maybeSingle();
  if (!client) return actionError("Cliente não encontrado. Recarregue a página.");
  const { data: previous } = await context.supabase
    .from("client_report_settings")
    .select("reminder_frequency, reminder_active_from")
    .eq("client_id", client.id)
    .eq("workspace_id", context.workspaceId)
    .maybeSingle();
  const values = parseReportSettingsForm(
    formData,
    previous
      ? { activeFrom: previous.reminder_active_from, frequency: previous.reminder_frequency }
      : null,
    isoDateInTimeZone(context.workspaceTimezone),
  );
  if (!values.success) {
    const { fieldErrors, message } = formErrors(values.error, settingsLabels);
    return rejectSubmission(formData, message, fieldErrors);
  }
  const { error } = previous
    ? await context.supabase
        .from("client_report_settings")
        .update(values.data)
        .eq("client_id", client.id)
        .eq("workspace_id", context.workspaceId)
    : await context.supabase
        .from("client_report_settings")
        .insert({ ...values.data, client_id: client.id, workspace_id: context.workspaceId });
  if (error) {
    if (error.code === "23505") {
      const message = "Outro cliente já usa esse código.";
      return rejectSubmission(formData, message, { reportKey: message });
    }
    return rejectSubmission(formData, databaseErrorMessage(error));
  }
  revalidateReportSurfaces(client.id);
  redirect(`/clientes/${client.id}/relatorios?status=settings-saved` as Route);
}

/** Anotação interna do período (o que mudou no negócio do cliente). Nunca vai para o relatório. */
export async function saveMetricsNote(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const metricsId = identifierSchema.safeParse(formData.get("metricsId"));
  if (!metricsId.success) return actionError("Período não identificado. Recarregue a página.");
  const note = z
    .string()
    .trim()
    .max(2000)
    .safeParse(String(formData.get("internalNote") ?? ""));
  if (!note.success) {
    const message = "A anotação passa de 2.000 caracteres.";
    return rejectSubmission(formData, message, { internalNote: message });
  }
  const context = await requireWorkspaceContext();
  const { data, error } = await context.supabase
    .from("client_report_metrics")
    .update({ internal_note: note.data || null })
    .eq("id", metricsId.data)
    .eq("workspace_id", context.workspaceId)
    .select("client_id")
    .maybeSingle();
  if (error || !data) return rejectSubmission(formData, databaseErrorMessage(error));
  revalidatePath(`/clientes/${data.client_id}/relatorios`);
  return { message: "Anotação salva.", status: "success" };
}
