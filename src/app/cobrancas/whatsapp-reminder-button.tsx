"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore, useTransition } from "react";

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
  if (blob.type === "image/png") return blob;
  // A área de transferência só aceita PNG de forma confiável entre navegadores: a imagem
  // própria em JPG ou WebP é redesenhada em PNG antes de ser copiada.
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((png) => (png ? resolve(png) : reject(new Error("image-type"))), "image/png"),
  );
}

/**
 * Abre a conversa numa aba nova. Se o navegador bloquear a janela, o aviso traz o link para
 * abrir com um clique, em vez de o botão parecer não ter feito nada.
 */
function openLink(href: string) {
  const opened = window.open(href, "_blank");
  if (opened) {
    opened.opener = null;
    return;
  }
  pushToast({
    action: { href, label: "Abrir conversa" },
    message: "O navegador bloqueou a nova aba.",
    tone: "warning",
  });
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
  // A imagem é baixada ao abrir a prévia: no clique ela já está pronta e a cópia e a nova aba
  // acontecem dentro do mesmo gesto do usuário, que os navegadores exigem para as duas coisas.
  const imageRef = useRef<Promise<Blob> | null>(null);
  // No computador o link do WhatsApp só leva texto: a imagem vai copiada e falta colar.
  const [pasteStep, setPasteStep] = useState(false);

  const loadImage = () => {
    if (!reminder.imageUrl) return Promise.reject(new Error("image"));
    if (!imageRef.current) {
      imageRef.current = imageBlob(reminder.imageUrl);
      // Falha aqui vira aviso só se o usuário pedir a imagem.
      imageRef.current.catch(() => undefined);
    }
    return imageRef.current;
  };

  const openPreview = () => {
    if (reminder.imageUrl) loadImage();
    setPasteStep(false);
    setOpen(true);
  };

  /**
   * O item recebe a promessa da imagem, não a imagem pronta: assim a cópia começa ainda dentro
   * do clique, que Safari e Chrome exigem, mesmo que o download não tenha terminado.
   */
  const copyImage = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": loadImage() })]);
      return true;
    } catch {
      return false;
    }
  };

  const record = () =>
    startTransition(async () => {
      const result = await recordChargeReminder(chargeId);
      if (!result.ok) {
        pushToast({ message: result.message, tone: "warning" });
        return;
      }
      setSentLabel("hoje");
    });

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(reminder.text);
      pushToast({ message: "Mensagem copiada." });
    } catch {
      pushToast({ message: "Não foi possível copiar a mensagem.", tone: "error" });
    }
  };

  const openChat = () => {
    if (!reminder.phone) return;
    openLink(whatsAppChatLink(reminder.phone, reminder.text));
    record();
  };

  // Celular: a folha de compartilhamento manda imagem e legenda de uma vez para o WhatsApp.
  // Computador: o link do WhatsApp não aceita anexo, então a imagem vai para a área de
  // transferência, a conversa abre com o texto escrito e a prévia mostra o passo que falta.
  const sendWithImage = async () => {
    const mobile =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches &&
      typeof navigator.share === "function";

    if (!mobile) {
      const copied = await copyImage();
      if (!copied) {
        pushToast({
          message: "Não foi possível copiar a imagem. A conversa abre só com o texto.",
          tone: "warning",
        });
      }
      setPasteStep(copied);
      openChat();
      return;
    }

    let blob: Blob;
    try {
      blob = await loadImage();
    } catch {
      pushToast({
        message: "A imagem não pôde ser carregada. A conversa abre só com o texto.",
        tone: "warning",
      });
      openChat();
      return;
    }
    const file = new File([blob], "lembrete-de-pagamento.png", { type: "image/png" });
    if (!navigator.canShare?.({ files: [file] })) {
      openChat();
      return;
    }
    // Alguns apps descartam o texto quando recebem imagem: ele fica copiado para colar.
    await navigator.clipboard.writeText(reminder.text).catch(() => undefined);
    try {
      await navigator.share({ files: [file], text: reminder.text });
    } catch (error) {
      // Fechar a folha de compartilhamento não é erro nem envio.
      if (error instanceof DOMException && error.name === "AbortError") return;
      pushToast({ message: "Não foi possível compartilhar a imagem.", tone: "warning" });
      return;
    }
    pushToast({
      message: "Se a legenda não apareceu, cole a mensagem: ela está copiada.",
      tone: "info",
    });
    record();
  };

  return (
    <>
      <button
        aria-label={`Cobrar no WhatsApp: ${description}`}
        className="button button--ghost button--small whatsapp-trigger"
        data-sent={sentLabel ? "true" : undefined}
        onClick={openPreview}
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
              <WhatsAppTime />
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

          {pasteStep ? (
            <div className="whatsapp-paste-step" role="status">
              <span className="whatsapp-paste-step__icon">
                <Icon className="size-4" name="image" />
              </span>
              <div>
                <strong>Falta colar a imagem</strong>
                <p>
                  O WhatsApp não deixa um site anexar imagem pelo link. Ela já está copiada: na
                  conversa que abriu, aperte <kbd>Ctrl</kbd>+<kbd>V</kbd> (no Mac, <kbd>⌘</kbd>+
                  <kbd>V</kbd>) e envie. O texto já está escrito na conversa.
                </p>
                <button
                  className="button button--ghost button--small"
                  onClick={async () => {
                    const copied = await copyImage();
                    pushToast(
                      copied
                        ? { message: "Imagem copiada de novo." }
                        : { message: "Não foi possível copiar a imagem.", tone: "error" },
                    );
                  }}
                  type="button"
                >
                  <Icon className="size-4" name="copy" /> Copiar a imagem de novo
                </button>
              </div>
            </div>
          ) : null}

          <div className="whatsapp-actions">
            {reminder.phone && reminder.imageUrl ? (
              <button
                className="button button--primary"
                disabled={pending}
                onClick={sendWithImage}
                type="button"
              >
                <Icon className="size-4" name="image" /> Enviar com imagem
              </button>
            ) : null}
            {reminder.phone ? (
              <button
                className={`button ${reminder.imageUrl ? "button--secondary" : "button--primary"}`}
                disabled={pending}
                onClick={openChat}
                type="button"
              >
                <Icon className="size-4" name="message" />{" "}
                {reminder.imageUrl ? "Só o texto" : "Abrir no WhatsApp"}
              </button>
            ) : null}
            <button
              className="button button--ghost whatsapp-actions__copy"
              onClick={copyText}
              type="button"
            >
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

/** Mostra o negrito (`*texto*`) e o itálico (`_texto_`) do WhatsApp como o cliente vai ver. */
export function WhatsAppFormatted({ text }: { text: string }) {
  return text.split(/(\*[^*\n]+\*|_[^_\n]+_)/g).map((part, index) => {
    if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) {
      return <strong key={index}>{part.slice(1, -1)}</strong>;
    }
    if (part.length > 2 && part.startsWith("_") && part.endsWith("_")) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return <span key={index}>{part}</span>;
  });
}

const subscribeToNothing = () => () => {};

function currentTime() {
  return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(
    new Date(),
  );
}

/**
 * Hora no canto do balão, como no WhatsApp. Só existe no navegador: o servidor está em outro
 * fuso, e a hora dele não bateria com a da tela.
 */
export function WhatsAppTime() {
  const time = useSyncExternalStore(subscribeToNothing, currentTime, () => null);
  return time ? (
    <span aria-hidden="true" className="whatsapp-preview__time">
      {time}
    </span>
  ) : null;
}
