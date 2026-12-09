"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { pushToast } from "@/components/ui/toast-store";
import { whatsAppChatLink } from "@/features/whatsapp/template";

import { recordChargeReminder } from "./reminder-actions";

export type WhatsAppReminderData = {
  clientId: string;
  /** Telefone já no formato da Meta (só dígitos, com DDI); nulo quando o cliente não tem. */
  phone: string | null;
  /** Imagem de cabeçalho configurada, a mesma do modelo da Meta. */
  imageUrl: string | null;
  /** Rótulo do último envio, já formatado no fuso do workspace. */
  remindedLabel: string | null;
  text: string;
};

async function imageBlob(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("image");
  const blob = await response.blob();
  // A área de transferência só aceita PNG de forma confiável entre navegadores.
  if (blob.type !== "image/png") throw new Error("image-type");
  return blob;
}

/**
 * Cobrança pelo WhatsApp do próprio usuário (ADR-0037): mostra a mensagem como o cliente vai
 * ver e abre a conversa com o texto pronto. Com imagem, o celular usa o compartilhamento do
 * sistema (imagem e legenda juntas); no computador a imagem vai para a área de transferência.
 */
export function WhatsAppReminderButton({
  chargeId,
  description,
  reminder,
}: {
  chargeId: string;
  description: string;
  reminder: WhatsAppReminderData;
}) {
  const [open, setOpen] = useState(false);
  const [sentLabel, setSentLabel] = useState(reminder.remindedLabel);
  const [pending, startTransition] = useTransition();

  const record = () =>
    startTransition(async () => {
      const result = await recordChargeReminder(chargeId);
      if (!result.ok) {
        pushToast({ message: result.message, tone: "warning" });
        return;
      }
      setSentLabel("hoje");
      pushToast({ message: "Lembrete marcado como enviado." });
    });

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(reminder.text);
      pushToast({ message: "Mensagem copiada." });
    } catch {
      pushToast({ message: "Não foi possível copiar a mensagem.", tone: "error" });
    }
  };

  const copyImage = async () => {
    if (!reminder.imageUrl) return false;
    try {
      const blob = await imageBlob(reminder.imageUrl);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return true;
    } catch {
      return false;
    }
  };

  const openChat = () => {
    if (!reminder.phone) return;
    window.open(whatsAppChatLink(reminder.phone, reminder.text), "_blank", "noopener");
    record();
  };

  // Celular: a folha de compartilhamento manda imagem e legenda de uma vez para o WhatsApp.
  // Computador: copia a imagem e abre a conversa com o texto já escrito.
  const sendWithImage = async () => {
    if (!reminder.imageUrl) return;
    try {
      const blob = await imageBlob(reminder.imageUrl);
      const file = new File([blob], "lembrete-de-pagamento.png", { type: "image/png" });
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      if (coarse && navigator.canShare?.({ files: [file] })) {
        await navigator.clipboard.writeText(reminder.text).catch(() => undefined);
        await navigator.share({ files: [file], text: reminder.text });
        record();
        return;
      }
    } catch (error) {
      // Fechar a folha de compartilhamento não é erro.
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
    const copied = await copyImage();
    if (!copied) {
      pushToast({ message: "Não foi possível copiar a imagem.", tone: "warning" });
      return;
    }
    pushToast({
      message: "Na conversa, cole a imagem com Ctrl+V. O texto já vai escrito.",
      title: "Imagem copiada",
      tone: "info",
    });
    openChat();
  };

  return (
    <>
      <button
        aria-label={`Cobrar no WhatsApp: ${description}`}
        className="button button--ghost button--small whatsapp-trigger"
        data-sent={sentLabel ? "true" : undefined}
        onClick={() => setOpen(true)}
        title={sentLabel ? `Lembrete enviado ${sentLabel}` : "Cobrar no WhatsApp"}
        type="button"
      >
        <Icon className="size-4" name={sentLabel ? "check" : "send"} />
        <span className="whatsapp-trigger__label">Cobrar</span>
      </button>
      <Modal
        description={
          sentLabel
            ? `Lembrete já enviado ${sentLabel}. Confira antes de mandar de novo.`
            : "Confira a mensagem e envie do seu WhatsApp."
        }
        icon="send"
        onClose={() => setOpen(false)}
        open={open}
        title={`Cobrar ${description}`}
      >
        <div className="grid gap-4">
          <figure className="whatsapp-preview">
            <div className="whatsapp-preview__bubble">
              {reminder.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- imagem externa configurada pelo usuário; o otimizador exigiria liberar cada domínio.
                <img alt="" className="whatsapp-preview__image" src={reminder.imageUrl} />
              ) : null}
              <p className="whatsapp-preview__text">
                <WhatsAppFormatted text={reminder.text} />
              </p>
            </div>
            <figcaption className="sr-only">Prévia da mensagem</figcaption>
          </figure>

          {reminder.phone ? null : (
            <p className="helper-note" role="note">
              <Icon className="size-4" name="info" />
              <span>
                Este cliente não tem telefone cadastrado. Copie a mensagem ou{" "}
                <Link className="underline" href={`/clientes/${reminder.clientId}`}>
                  cadastre o telefone na ficha
                </Link>
                .
              </span>
            </p>
          )}

          <div className="whatsapp-actions">
            {reminder.phone && reminder.imageUrl ? (
              <button
                className="button button--primary"
                disabled={pending}
                onClick={sendWithImage}
                type="button"
              >
                <Icon className="size-4" name="send" /> Enviar com imagem
              </button>
            ) : null}
            {reminder.phone ? (
              <button
                className={`button ${reminder.imageUrl ? "button--ghost" : "button--primary"}`}
                disabled={pending}
                onClick={openChat}
                type="button"
              >
                <Icon className="size-4" name="phone" />{" "}
                {reminder.imageUrl ? "Só o texto" : "Abrir no WhatsApp"}
              </button>
            ) : null}
            <button className="button button--ghost" onClick={copyText} type="button">
              <Icon className="size-4" name="copy" /> Copiar mensagem
            </button>
            {reminder.phone ? null : (
              <button
                className="button button--ghost"
                disabled={pending}
                onClick={record}
                type="button"
              >
                <Icon className="size-4" name="check" /> Marcar como enviado
              </button>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}

/** Mostra o negrito do WhatsApp (`*texto*`) como o cliente vai ver. */
export function WhatsAppFormatted({ text }: { text: string }) {
  return text
    .split(/(\*[^*\n]+\*)/g)
    .map((part, index) =>
      part.startsWith("*") && part.endsWith("*") && part.length > 2 ? (
        <strong key={index}>{part.slice(1, -1)}</strong>
      ) : (
        <span key={index}>{part}</span>
      ),
    );
}
