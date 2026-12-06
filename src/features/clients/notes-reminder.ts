import { z } from "zod";

/**
 * Data opcional ao lado das "Observações de atenção": salvar com ela cria um lembrete em
 * Alertas, ligado ao cliente. Reaproveita os lembretes avulsos (manual_alerts) em vez de uma
 * coluna nova: a central, a ficha, o painel e a repetição já sabem lidar com eles.
 *
 * O campo volta sempre vazio: cada envio com data cria um lembrete, e os já criados são
 * resolvidos, adiados ou excluídos na própria ficha ou na central.
 */
export const notesReminderField = "notesReminderOn";

export const notesReminderMessages = {
  invalid: "Escolha uma data válida para o lembrete.",
  missingNotes: "Escreva a observação de atenção para criar o lembrete.",
  past: "O lembrete precisa ser para hoje ou uma data futura.",
};

export type NotesReminder = { dueOn: string; notes: string };

/** Lê a data do lembrete. `null` quando o campo veio vazio. */
export function parseNotesReminder(
  formData: FormData,
  notes: string | null | undefined,
  today: string,
): { error: string; success: false } | { data: NotesReminder | null; success: true } {
  const raw = String(formData.get(notesReminderField) ?? "").trim();
  if (!raw) return { data: null, success: true };
  if (!z.iso.date().safeParse(raw).success) {
    return { error: notesReminderMessages.invalid, success: false };
  }
  if (!notes?.trim()) return { error: notesReminderMessages.missingNotes, success: false };
  if (raw < today) return { error: notesReminderMessages.past, success: false };
  return { data: { dueOn: raw, notes: notes.trim() }, success: true };
}

/** Linha do lembrete avulso: título com o nome do cliente e a observação como nota. */
export function notesReminderRow(
  reminder: NotesReminder,
  client: { id: string; name: string },
  workspaceId: string,
) {
  const notes = reminder.notes.length > 1000 ? `${reminder.notes.slice(0, 999)}…` : reminder.notes;
  return {
    client_id: client.id,
    due_on: reminder.dueOn,
    notes,
    recurrence: "none",
    recurrence_anchor_on: reminder.dueOn,
    severity: "warning",
    title: `Rever observação: ${client.name}`.slice(0, 120),
    workspace_id: workspaceId,
  } as const;
}
