import Link from "next/link";
import { useId } from "react";

/**
 * Símbolo da marca desenhado em vetor: os três brotos e a estrela do logo, sem o nome.
 * O PNG completo trazia o texto "Fate Light" espremido em 44 px, ilegível e repetido ao lado
 * do nome; o vetor fica nítido em qualquer tamanho e densidade de tela.
 */
export function BrandGlyph({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg aria-hidden="true" className={className} focusable="false" viewBox="3.5 1.5 41 41">
      <defs>
        <linearGradient id={`${id}-leaf`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#3fae8f" />
          <stop offset="1" stopColor="#1f6f8b" />
        </linearGradient>
        <linearGradient id={`${id}-leaf-alt`} x1="1" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#3a7fc1" />
          <stop offset="1" stopColor="#17696f" />
        </linearGradient>
        <radialGradient id={`${id}-star`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff6d6" />
          <stop offset="0.45" stopColor="#f2b843" />
          <stop offset="1" stopColor="#c98a1c" />
        </radialGradient>
      </defs>
      {/* Estrela de quatro pontas. */}
      <path
        d="M24 2.5c.9 5 2.3 6.6 7.5 7.5-5.2.9-6.6 2.5-7.5 7.5-.9-5-2.3-6.6-7.5-7.5 5.2-.9 6.6-2.5 7.5-7.5Z"
        fill={`url(#${id}-star)`}
      />
      {/* Broto da esquerda, do centro e da direita. */}
      <path
        d="M23.4 41.5C17.5 40 10.5 35 7.6 24.8c7.5.6 13.8 5.4 15.8 16.7Z"
        fill={`url(#${id}-leaf)`}
      />
      <path
        d="M24 41.6c-4.4-6.5-4.6-14.5 1.6-22.3 4.4 7.2 3.5 15.4-1.6 22.3Z"
        fill={`url(#${id}-leaf)`}
      />
      <path
        d="M24.6 41.5c2-11.3 8.3-16.1 15.8-16.7-2.9 10.2-9.9 15.2-15.8 16.7Z"
        fill={`url(#${id}-leaf-alt)`}
      />
      <path
        d="M23.4 41.2c-2.6-6-6.5-10.4-12.2-13.6M24.2 40.4c-.4-6.2.2-11.8 1.3-17.6M25 41.2c2.6-6 6.3-10.2 12-13.4"
        fill="none"
        stroke="#ffffff"
        strokeLinecap="round"
        strokeOpacity="0.55"
        strokeWidth="0.9"
      />
    </svg>
  );
}

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    // Versão completa: o nome vem do texto visível (a regra de acessibilidade exige que o rótulo
    // contenha o que se vê). Só a versão compacta, sem texto, precisa de aria-label.
    <Link
      aria-label={compact ? "Fate Light — ir para a visão geral" : undefined}
      className="brand-mark"
      href="/dashboard"
    >
      <span className="brand-mark__image">
        <BrandGlyph className="brand-mark__glyph" />
      </span>
      {!compact ? (
        <span className="brand-mark__copy">
          <strong>Fate Light</strong>
          <small>Clareza financeira. Caminho certo.</small>
        </span>
      ) : null}
    </Link>
  );
}
