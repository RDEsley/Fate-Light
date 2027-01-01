import { percentOf } from "@/features/planning/allocation";

export type BarPart = { cents: number; id: string; kind: string; name: string };

/**
 * Uma barra só para o total, dividida por destino. É um resumo visual: nome e valor de cada
 * parte ficam em texto na lista ao lado, então a barra sai da leitura de tela.
 */
export function AllocationBar({ parts }: { parts: BarPart[] }) {
  const total = parts.reduce((sum, part) => sum + Math.max(part.cents, 0), 0);
  return (
    <div aria-hidden="true" className="money-bar">
      {total ? (
        parts
          .filter((part) => part.cents > 0)
          .map((part) => (
            <span
              data-kind={part.kind}
              key={part.id}
              style={{ flexGrow: Math.max(percentOf(part.cents, total), 1) }}
              title={part.name}
            />
          ))
      ) : (
        <span data-kind="empty" />
      )}
    </div>
  );
}
