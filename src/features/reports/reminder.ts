import { addDays, formatDatePtBr } from "@/features/mvp/format";

import {
  addCycles,
  addMonths,
  clampedDayOf,
  cyclePeriod,
  cycleStartOf,
  isCycleStartDay,
  monthPeriod,
  monthStartOf,
  weekPeriod,
  weekStartOf,
  type ReportPeriod,
} from "./periods";

/**
 * Lembrete de envio de relatório (ADR-0039). Nada é gravado em `manual_alerts`: a Central de
 * atenção calcula, a cada leitura, quais períodos já terminaram, quando o relatório deve sair
 * e se ele já foi marcado como enviado. Marcar como enviado é o que faz o lembrete sumir.
 */

export const reminderFrequencies = ["off", "monthly", "weekly"] as const;
export type ReminderFrequency = (typeof reminderFrequencies)[number];
export const reminderAnchors = ["billing", "day_of_month", "weekday"] as const;
export type ReminderAnchor = (typeof reminderAnchors)[number];

/** Dia usado quando o lembrete é pelo vencimento e o cliente não tem cobrança recorrente. */
export const fallbackReportDay = 5;
export const defaultReminderLeadDays = 1;
export const maxReminderLeadDays = 15;

export type ReportReminderSettings = {
  activeFrom: string | null;
  anchor: ReminderAnchor;
  /** Dia de início do ciclo de cobrança (1 a 28). Com ele, o lembrete mensal é por ciclo. */
  cycleStartDay?: number | null;
  dayOfMonth: number | null;
  frequency: ReminderFrequency;
  leadDays: number;
  weekday: number | null;
};

/** Vencimentos do cliente: datas das cobranças recorrentes e o dia da série. */
export type BillingAnchor = { billingDay: number | null; dueDates: string[] };

export type DueReportReminder = {
  /** Data que ancora o envio: o vencimento, o dia fixo ou o dia da semana. */
  anchorOn: string;
  period: ReportPeriod;
  /** Dia de enviar: a âncora menos a antecedência. É a data do alerta. */
  sendOn: string;
  /** Pelo vencimento, mas sem cobrança recorrente: caiu no dia fixo. */
  usedFallback: boolean;
};

export const weekdayLabels = [
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
  "domingo",
];

type ServiceLike = {
  billing_type: string;
  id: string;
  next_due_date: string | null;
  status: string;
};
type ChargeLike = {
  billing_day: number | null;
  client_service_id: string | null;
  due_date: string | null;
  status: string;
};

/**
 * Âncora de cobrança do cliente a partir dos serviços recorrentes ativos: as datas das cobranças
 * (pagas ou pendentes, que é quando o cliente paga) e o dia da série (ADR-0027). Cobrança
 * cancelada e serviço de venda única não contam.
 */
export function billingAnchorFor(services: ServiceLike[], charges: ChargeLike[]): BillingAnchor {
  const recurring = services.filter(
    (service) => service.status === "active" && service.billing_type !== "single",
  );
  const ids = new Set(recurring.map((service) => service.id));
  const linked = charges.filter(
    (charge) =>
      charge.status !== "cancelled" &&
      charge.client_service_id !== null &&
      ids.has(charge.client_service_id) &&
      charge.due_date !== null,
  );
  const dueDates = linked.map((charge) => charge.due_date as string).sort();
  const latest = [...linked].sort((a, b) => ((a.due_date ?? "") < (b.due_date ?? "") ? 1 : -1))[0];
  const nextDue = recurring
    .map((service) => service.next_due_date)
    .filter((date): date is string => Boolean(date))
    .sort()[0];
  const billingDay =
    latest?.billing_day ??
    (latest?.due_date ? Number(latest.due_date.slice(8, 10)) : null) ??
    (nextDue ? Number(nextDue.slice(8, 10)) : null);
  return { billingDay: recurring.length ? billingDay : null, dueDates };
}

/** Serviços existem, mas todos os vigentes estão pausados: o cliente está em pausa. */
export function allServicesPaused(services: Pick<ServiceLike, "status">[]) {
  const current = services.filter((service) => service.status !== "ended");
  return current.length > 0 && current.every((service) => service.status === "paused");
}

function monthlyAnchor(
  settings: ReportReminderSettings,
  billing: BillingAnchor,
  sendMonth: string,
) {
  const fixedDay = settings.dayOfMonth ?? fallbackReportDay;
  if (settings.anchor === "day_of_month") {
    return { anchorOn: clampedDayOf(sendMonth, fixedDay), usedFallback: false };
  }
  const due = billing.dueDates.find((date) => monthStartOf(date) === sendMonth);
  if (due) return { anchorOn: due, usedFallback: false };
  if (billing.billingDay) {
    return { anchorOn: clampedDayOf(sendMonth, billing.billingDay), usedFallback: false };
  }
  return { anchorOn: clampedDayOf(sendMonth, fixedDay), usedFallback: true };
}

/**
 * Relatórios que já deveriam estar a caminho e ainda não foram enviados. Só períodos encerrados
 * entram (não há relatório de um mês em curso), e no máximo os dois últimos: um relatório
 * esquecido há meses não fica cobrando para sempre. Períodos anteriores à ativação do lembrete
 * também ficam de fora, exceto o imediatamente anterior, que é o que se envia agora.
 */
export function dueReportReminders(
  settings: ReportReminderSettings,
  billing: BillingAnchor,
  today: string,
  sentPeriodStarts: ReadonlySet<string>,
): DueReportReminder[] {
  if (settings.frequency === "off" || !settings.activeFrom) return [];
  const lead = Math.min(Math.max(settings.leadDays, 0), maxReminderLeadDays);

  if (settings.frequency === "monthly" && isCycleStartDay(settings.cycleStartDay ?? 0)) {
    return dueCycleReminders(settings, billing, today, sentPeriodStarts, lead);
  }

  if (settings.frequency === "monthly") {
    const current = monthStartOf(today);
    const earliest = addMonths(monthStartOf(settings.activeFrom), -1);
    return [addMonths(current, -2), addMonths(current, -1)]
      .filter((start) => start >= earliest && !sentPeriodStarts.has(start))
      .map((start) => {
        const anchor = monthlyAnchor(settings, billing, addMonths(start, 1));
        return {
          ...anchor,
          period: monthPeriod(start),
          sendOn: addDays(anchor.anchorOn, -lead),
        };
      });
  }

  const current = weekStartOf(today);
  const earliest = addDays(weekStartOf(settings.activeFrom), -7);
  const weekday = settings.weekday ?? 1;
  return [addDays(current, -14), addDays(current, -7)]
    .filter((start) => start >= earliest && !sentPeriodStarts.has(start))
    .map((start) => {
      const anchorOn = addDays(start, 7 + weekday - 1);
      return {
        anchorOn,
        period: weekPeriod(start),
        sendOn: addDays(anchorOn, -lead),
        usedFallback: false,
      };
    });
}

/**
 * Lembrete por ciclo de cobrança: o relatório é do último ciclo fechado. A âncora (vencimento ou
 * dia fixo) é a primeira a partir do dia seguinte ao fim do ciclo, e o envio nunca é marcado para
 * antes de o ciclo terminar, mesmo com antecedência: os números do último dia ainda faltariam.
 */
function dueCycleReminders(
  settings: ReportReminderSettings,
  billing: BillingAnchor,
  today: string,
  sentPeriodStarts: ReadonlySet<string>,
  lead: number,
): DueReportReminder[] {
  const day = settings.cycleStartDay as number;
  const current = cycleStartOf(today, day);
  const earliest = addCycles(cycleStartOf(settings.activeFrom as string, day), -1);
  return [addCycles(current, -2), addCycles(current, -1)]
    .filter((start) => start >= earliest && !sentPeriodStarts.has(start))
    .map((start) => {
      const period = cyclePeriod(start);
      const afterEnd = addDays(period.end, 1);
      let anchor = monthlyAnchor(settings, billing, monthStartOf(afterEnd));
      if (anchor.anchorOn < afterEnd) {
        anchor = monthlyAnchor(settings, billing, addMonths(monthStartOf(afterEnd), 1));
      }
      const leadDate = addDays(anchor.anchorOn, -lead);
      return { ...anchor, period, sendOn: leadDate < afterEnd ? afterEnd : leadDate };
    });
}

/** Frase da configuração: "1 dia antes do vencimento (dia 10)". */
export function describeReminder(settings: ReportReminderSettings, billing: BillingAnchor) {
  if (settings.frequency === "off") return "Lembrete desligado.";
  const lead =
    settings.leadDays === 0
      ? "no dia"
      : `${settings.leadDays} ${settings.leadDays === 1 ? "dia" : "dias"} antes`;
  if (settings.frequency === "weekly") {
    const weekday = settings.weekday ?? 1;
    const day = weekdayLabels[weekday - 1];
    // Sábado e domingo são masculinos: "no sábado", "1 dia antes do domingo".
    const [on, of] = weekday >= 6 ? ["no", "do"] : ["na", "da"];
    return `Toda semana, ${lead === "no dia" ? `${on} ${day}` : `${lead} ${of} ${day}`}, sobre a semana anterior.`;
  }
  const about = isCycleStartDay(settings.cycleStartDay ?? 0)
    ? `sobre o ciclo anterior (do dia ${settings.cycleStartDay} à véspera no mês seguinte)`
    : "sobre o mês anterior";
  if (settings.anchor === "day_of_month") {
    const day = settings.dayOfMonth ?? fallbackReportDay;
    return `Todo mês, ${lead === "no dia" ? `no dia ${day}` : `${lead} do dia ${day}`}, ${about}.`;
  }
  if (!billing.billingDay && !billing.dueDates.length) {
    const day = settings.dayOfMonth ?? fallbackReportDay;
    return `Sem cobrança recorrente: o lembrete usa o dia ${day} até haver um vencimento.`;
  }
  const day = billing.billingDay ? ` (dia ${billing.billingDay})` : "";
  return `Todo mês, ${lead === "no dia" ? "no dia do vencimento" : `${lead} do vencimento`}${day}, ${about}.`;
}

/** "Enviar até 09/12/2026". */
export function sendByLabel(reminder: Pick<DueReportReminder, "sendOn">) {
  return `Enviar até ${formatDatePtBr(reminder.sendOn)}`;
}
