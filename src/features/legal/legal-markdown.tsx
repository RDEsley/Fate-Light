import { Fragment, type ReactNode } from "react";

/** Só os endereços escritos entre crases ganham fonte de código; o resto é texto puro. */
function inline(text: string): ReactNode {
  return text.split(/`([^`]+)`/).map((part, index) =>
    index % 2 ? (
      <code className="text-[0.9em] font-semibold break-words" key={index}>
        {part}
      </code>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}

function block(source: string, key: number): ReactNode {
  const heading = /^(#{1,3})\s+(.+)$/.exec(source);
  if (heading) {
    // O título do documento já abre a página; repetir aqui criaria um segundo h1.
    if (heading[1] === "#") return null;
    return heading[1] === "##" ? (
      <h2 className="mt-4 text-lg leading-snug font-black tracking-tight" key={key}>
        {inline(heading[2] ?? "")}
      </h2>
    ) : (
      <h3 className="mt-2 font-black" key={key}>
        {inline(heading[2] ?? "")}
      </h3>
    );
  }
  const lines = source.split("\n");
  if (lines.every((line) => line.startsWith("- "))) {
    return (
      <ul className="grid list-disc gap-1.5 pl-5" key={key}>
        {lines.map((line) => (
          <li key={line}>{inline(line.slice(2))}</li>
        ))}
      </ul>
    );
  }
  return (
    <p className="whitespace-pre-line" key={key}>
      {inline(source)}
    </p>
  );
}

/**
 * Mostra os documentos legais publicados. Cobre só a sintaxe que eles usam (títulos, listas e
 * trechos entre crases) e monta elementos React, sem HTML vindo do banco.
 */
export function LegalMarkdown({ source }: { source: string }) {
  const blocks = source
    .replaceAll("\r\n", "\n")
    // Título ou lista colados no parágrafo anterior também viram bloco próprio.
    .replace(/^(#{1,3} .+)$/gm, "\n$1\n")
    .replace(/^(?!- )(.+)\n(?=- )/gm, "$1\n\n")
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
  return (
    <div className="text-foreground mt-7 grid grid-cols-[minmax(0,1fr)] gap-3 text-sm leading-7">
      {blocks.map(block)}
    </div>
  );
}
