"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { Icon, type IconName } from "./icon";
import type { ToastAction, ToastTone } from "./toast-store";

const duration = 6500;
/** Aviso com ação (Desfazer) fica mais tempo: dá para ler, decidir e clicar sem correr. */
const actionDuration = 10000;
/** Espelha a duração de `status-toast-leave` no globals.css. */
const exitDuration = 180;

const noopSubscribe = () => () => {};

/** `true` só depois da hidratação, sem passar por um efeito com setState — evita
 * cascata de render e funciona porque o snapshot do servidor sempre é `false`. */
function useMounted() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

const titles: Record<ToastTone, string> = {
  error: "Não deu certo",
  info: "Para você saber",
  success: "Tudo certo",
  warning: "Atenção",
};

const icons: Record<ToastTone, IconName> = {
  error: "alert-circle",
  info: "info",
  success: "check",
  warning: "alert",
};

export function ToastNotification({
  action,
  message,
  onDismiss,
  title,
  tone = "success",
}: {
  action?: ToastAction;
  message: string;
  /** Chamado quando o cartão termina de sair, por tempo ou pelo botão de fechar. */
  onDismiss?: () => void;
  title?: string;
  tone?: ToastTone;
}) {
  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  // O toast é fixo à viewport, mas quem o chama costuma viver dentro do wrapper animado
  // de entrada da página (`data-animate="enter"`). Enquanto esse wrapper anima seu
  // transform, ele vira containing block e o toast passa a ancorar nele em vez da tela.
  // Um portal para a pilha de avisos resolve isso de vez, não importa o que anime ao
  // redor. Só pode existir depois da hidratação, porque o portal precisa do DOM real.
  const mounted = useMounted();
  // Erro não some sozinho: a mensagem costuma dizer o que corrigir, e no celular 6,5 s nem
  // sempre bastam para ler (WCAG 2.2.1). Ele fica até a pessoa fechar ou ser substituído.
  const persistent = tone === "error";
  const total = action ? actionDuration : duration;
  const remaining = useRef(total);
  const [running, setRunning] = useState(false);
  const startedAt = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const exitTimer = useRef<number | undefined>(undefined);
  const dismissRef = useRef(onDismiss);

  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  // Sai em dois tempos: primeiro a animação de saída, depois a remoção de fato.
  const leave = useCallback(() => {
    window.clearTimeout(timer.current);
    setLeaving(true);
    exitTimer.current = window.setTimeout(() => {
      setVisible(false);
      dismissRef.current?.();
    }, exitDuration);
  }, []);

  const startTimer = useCallback(() => {
    if (persistent) return;
    startedAt.current = performance.now();
    timer.current = window.setTimeout(leave, remaining.current);
  }, [leave, persistent]);

  useEffect(() => {
    startTimer();
    return () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(exitTimer.current);
    };
  }, [startTimer]);

  if (!visible || !mounted) return null;

  // Pausa com o ponteiro em cima, com o foco dentro (teclado e leitor de tela) e com o toque,
  // que no celular não gera hover. Retoma quando o ponteiro ou o foco saem.
  const pause = () => {
    if (persistent || paused || leaving) return;
    window.clearTimeout(timer.current);
    remaining.current = Math.max(0, remaining.current - (performance.now() - startedAt.current));
    setPaused(true);
  };

  const resume = () => {
    if (!paused) return;
    setPaused(false);
    startTimer();
  };

  return createPortal(
    <div
      className="status-toast"
      data-leaving={leaving ? "true" : undefined}
      data-paused={paused}
      data-tone={tone}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) resume();
      }}
      onFocus={pause}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onTouchStart={pause}
      role={tone === "error" ? "alert" : "status"}
    >
      {tone === "success" ? (
        <span aria-hidden="true" className="status-toast__confetti">
          {Array.from({ length: 5 }, (_, index) => (
            <i key={index} />
          ))}
        </span>
      ) : null}
      <span className="status-toast__icon">
        <Icon className="size-4" name={icons[tone]} />
      </span>
      <span className="min-w-0 flex-1">
        <strong className="status-toast__title">{title ?? titles[tone]}</strong>
        <span className="status-toast__message">{message}</span>
        {action && "href" in action ? (
          <a className="status-toast__action" href={action.href}>
            {action.label}
          </a>
        ) : null}
        {action && "onAction" in action ? (
          <button
            className="status-toast__action"
            disabled={running}
            onClick={async () => {
              setRunning(true);
              try {
                await action.onAction();
              } finally {
                leave();
              }
            }}
            type="button"
          >
            {running ? (action.pendingLabel ?? action.label) : action.label}
          </button>
        ) : null}
      </span>
      <button aria-label="Fechar notificação" onClick={leave} type="button">
        <Icon className="size-4" name="x" />
      </button>
      {persistent ? null : (
        <span className="status-toast__progress" style={{ animationDuration: `${total}ms` }} />
      )}
    </div>,
    document.getElementById("toast-viewport") ??
      document.getElementById("portal-root") ??
      document.body,
  );
}
