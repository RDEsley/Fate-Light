import type { SendResult } from "./cloud-api";
import { normalizeWhatsAppPhone } from "./phone";
import type { ReminderMessage } from "./template";

const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [1_000, 2_000] as const;
/** Clientes reservados por chamada: um lote pequeno termina bem antes do limite da função. */
export const REMINDER_BATCH_SIZE = 25;
/** Envios simultâneos à Meta dentro de um lote. */
const SEND_CONCURRENCY = 5;
/** Gravar o resultado é repetido; reenviar a mensagem, nunca. */
const RECORD_ATTEMPTS = 3;

export type ClaimedReminder = {
  access_token: string;
  amount: number;
  contact_name: string;
  delivery_id: string;
  description: string;
  due_date: string;
  header_image_url: string | null;
  phone_number_id: string;
  pix_key: string | null;
  recipient_phone: string;
  template_language: string;
  template_name: string;
};

export type ReminderRunDependencies = {
  claim: (limit: number) => Promise<ClaimedReminder[] | null | undefined>;
  /** Marca o início do envio: entrega marcada e sem resultado nunca é reenviada. */
  markDispatch?: (deliveryIds: string[]) => Promise<void>;
  record: (
    deliveryId: string,
    messageId: string | null,
    error: string | null,
    retry: boolean,
  ) => Promise<void>;
  send: (input: {
    accessToken: string;
    message: ReminderMessage;
    phoneNumberId: string;
  }) => Promise<SendResult>;
  wait?: (milliseconds: number) => Promise<void>;
  /** Instante (ms) a partir do qual nenhum lote novo é reservado. */
  deadline?: number;
  now?: () => number;
};

export type ReminderRunSummary = { claimed: number; failed: number; sent: number };

function pause(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Cobranças do mesmo cliente que vencem no mesmo dia viram uma única mensagem: serviços
 * listados juntos e valor somado. Cada cobrança mantém a própria linha de histórico.
 */
function groupReminders(reminders: ClaimedReminder[]) {
  const groups = new Map<string, ClaimedReminder[]>();
  for (const reminder of reminders) {
    const key = [
      // Credencial e Pix entram na chave: dois workspaces com o mesmo número não se misturam.
      reminder.access_token,
      reminder.pix_key,
      reminder.phone_number_id,
      reminder.template_name,
      reminder.recipient_phone,
      reminder.due_date,
    ].join("|");
    groups.set(key, [...(groups.get(key) ?? []), reminder]);
  }
  return [...groups.values()];
}

function joinServices(descriptions: string[]) {
  const unique = [...new Set(descriptions.map((value) => value.trim()).filter(Boolean))];
  if (unique.length <= 1) return unique[0] ?? "";
  return `${unique.slice(0, -1).join(", ")} e ${unique[unique.length - 1]}`;
}

function sumAmounts(group: ClaimedReminder[]) {
  const cents = group.reduce((total, item) => total + Math.round(Number(item.amount) * 100), 0);
  return cents / 100;
}

/** Executa `task` para cada item com no máximo `limit` em andamento. */
async function forEachLimited<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      if (item !== undefined) await task(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/**
 * Reserva e envia os lembretes do dia em lotes, com alguns envios simultâneos, até acabar o
 * que há para enviar ou o prazo da execução. Falhas que podem ser repetidas voltam nos lotes
 * seguintes, com pequenas pausas, até o limite de três tentativas da função SQL.
 */
export async function runReminders(deps: ReminderRunDependencies): Promise<ReminderRunSummary> {
  const outcomes = new Map<string, boolean>();
  const now = deps.now ?? Date.now;
  let recordError: unknown = null;
  let retryRounds = 0;

  // Falhar ao gravar um resultado não pode abandonar os demais: eles já estão reservados e o
  // agendamento expira na virada do dia. O erro sobe no fim, para a execução sair como falha.
  const record = async (
    deliveryId: string,
    messageId: string | null,
    error: string | null,
    retry = true,
  ) => {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < RECORD_ATTEMPTS; attempt += 1) {
      try {
        await deps.record(deliveryId, messageId, error, retry);
        return;
      } catch (cause) {
        lastError = cause;
      }
    }
    recordError ??= lastError;
  };

  const deliver = async (group: ClaimedReminder[]) => {
    const [leader] = group;
    if (!leader) return false;
    for (const item of group) outcomes.set(item.delivery_id, false);

    const phone = normalizeWhatsAppPhone(leader.recipient_phone);
    if (!phone) {
      for (const item of group) {
        await record(item.delivery_id, null, "Telefone do cliente inválido.");
      }
      return true;
    }

    if (deps.markDispatch) {
      try {
        await deps.markDispatch(group.map((item) => item.delivery_id));
      } catch {
        // Sem a marca, um travamento depois do envio levaria a reenviar: melhor não enviar agora.
        for (const item of group) {
          await record(item.delivery_id, null, "Não foi possível preparar o envio.");
        }
        return true;
      }
    }

    const result = await deps.send({
      accessToken: leader.access_token,
      message: {
        amount: sumAmounts(group),
        contactName: leader.contact_name,
        description: joinServices(group.map((item) => item.description)),
        dueDate: leader.due_date,
        headerImageUrl: leader.header_image_url,
        pixKey: leader.pix_key,
        recipientPhone: phone,
        templateLanguage: leader.template_language,
        templateName: leader.template_name,
      },
      phoneNumberId: leader.phone_number_id,
    });

    if (result.ok) {
      // O id da Meta é único por linha: a primeira recebe o id real; as demais do mesmo envio
      // guardam uma variação rastreável, que o webhook também atualiza.
      for (const [index, item] of group.entries()) {
        await record(
          item.delivery_id,
          index === 0 ? result.messageId : `${result.messageId}#${index + 1}`,
          null,
        );
        outcomes.set(item.delivery_id, true);
      }
      return false;
    }

    const retry = result.retry ?? true;
    for (const item of group) await record(item.delivery_id, null, result.error, retry);
    return retry;
  };

  while (deps.deadline === undefined || now() < deps.deadline) {
    const reminders = (await deps.claim(REMINDER_BATCH_SIZE)) ?? [];
    if (reminders.length === 0) break;

    const groups = groupReminders(reminders);
    let retryableFailure = false;
    await forEachLimited(groups, SEND_CONCURRENCY, async (group) => {
      if (await deliver(group)) retryableFailure = true;
    });

    if (retryableFailure) {
      if (retryRounds >= MAX_ATTEMPTS - 1) break;
      await (deps.wait ?? pause)(RETRY_DELAYS_MS[retryRounds] ?? 2_000);
      retryRounds += 1;
      continue;
    }
    // Lote incompleto e sem nada a repetir: não sobrou o que reservar.
    if (groups.length < REMINDER_BATCH_SIZE) break;
  }

  if (recordError) throw recordError;

  const sent = [...outcomes.values()].filter(Boolean).length;
  return { claimed: outcomes.size, failed: outcomes.size - sent, sent };
}
