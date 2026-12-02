"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Leitor de tela e teclado começam pelo aviso, não pelo topo de uma página que não carregou.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <main className="bg-canvas text-foreground grid min-h-screen place-items-center px-6">
      <section
        className="border-line bg-surface max-w-lg rounded-2xl border p-8 text-center"
        role="alert"
      >
        <h1 className="text-2xl font-semibold outline-none" ref={heading} tabIndex={-1}>
          Não foi possível carregar esta tela
        </h1>
        <p className="text-muted mt-3">
          Tente novamente. Se o problema continuar, volte ao dashboard.
        </p>
        {error.digest ? (
          <p className="text-muted mt-2 text-sm">
            Código para o suporte: <code>{error.digest}</code>
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            className="bg-brand text-brand-contrast rounded-xl px-5 py-3 font-semibold"
            onClick={reset}
            type="button"
          >
            Tentar novamente
          </button>
          <Link className="border-line rounded-xl border px-5 py-3 font-semibold" href="/dashboard">
            Voltar ao dashboard
          </Link>
        </div>
      </section>
    </main>
  );
}
