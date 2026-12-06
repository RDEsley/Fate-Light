import { z } from "zod";

import { addDays, formatDatePtBr } from "@/features/mvp/format";

/** Antecedência do lembrete de fim de contrato, em dias. */
export const contractReminderLeadDays = 30;

export const contractPeriodMessage = "O fim do contrato não pode ser antes do início.";

const optionalText = (maximum: number) =>
  z.union([z.literal(""), z.string().trim().min(1).max(maximum)]);

export const clientContractSchema = z
  .object({
    autoRenews: z.boolean(),
    endsOn: z.union([z.literal(""), z.iso.date()]),
    minimumTerm: optionalText(200),
    notes: z.string().trim().max(2000),
    startsOn: z.iso.date(),
    terminationFee: optionalText(200),
    title: z.string().trim().min(2).max(120),
  })
  // O banco recusa o mesmo caso (client_contracts_period_check); aqui o erro fica no campo.
  .refine((values) => !values.endsOn || values.endsOn >= values.startsOn, {
    message: contractPeriodMessage,
    path: ["endsOn"],
  });

export function parseClientContractForm(formData: FormData) {
  const text = (field: string) => String(formData.get(field) ?? "");
  const parsed = clientContractSchema.safeParse({
    autoRenews: formData.get("autoRenews") === "on",
    endsOn: text("endsOn"),
    minimumTerm: text("minimumTerm"),
    notes: text("notes"),
    startsOn: text("startsOn"),
    terminationFee: text("terminationFee"),
    title: text("title") || "Contrato",
  });
  if (!parsed.success) return { error: parsed.error, success: false as const };
  return {
    data: {
      auto_renews: parsed.data.autoRenews,
      ends_on: parsed.data.endsOn || null,
      minimum_term: parsed.data.minimumTerm || null,
      notes: parsed.data.notes || null,
      starts_on: parsed.data.startsOn,
      termination_fee: parsed.data.terminationFee || null,
      title: parsed.data.title,
    },
    success: true as const,
  };
}

/**
 * Lembrete do fim do contrato: 30 dias antes, ou hoje se o fim já está mais perto. Renovação
 * automática ainda pede atenção (reajuste, condições), então o lembrete vale para os dois.
 */
export function contractReminder(
  contract: { auto_renews: boolean; ends_on: string; title: string },
  clientName: string,
  today: string,
) {
  const leadDate = addDays(contract.ends_on, -contractReminderLeadDays);
  const dueOn = leadDate < today ? today : leadDate;
  const ends = formatDatePtBr(contract.ends_on);
  return {
    due_on: dueOn,
    notes: contract.auto_renews
      ? `${contract.title} renova automaticamente em ${ends}. Confira reajuste e condições antes da renovação.`
      : `${contract.title} termina em ${ends}. Decida se renova, renegocia ou encerra.`,
    title:
      `Contrato de ${clientName}: ${contract.auto_renews ? "renova" : "termina"} em ${ends}`.slice(
        0,
        120,
      ),
  };
}

/** Situação mostrada no card: vigente, termina em breve ou encerrado. */
export function contractStatus(endsOn: string | null, today: string) {
  if (!endsOn) return "open" as const;
  if (endsOn < today) return "ended" as const;
  if (endsOn <= addDays(today, contractReminderLeadDays)) return "ending" as const;
  return "active" as const;
}
