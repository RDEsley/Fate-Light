import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { defaultPageSize, pageSizes } from "@/features/search/pagination";

type Target = { page: number; size: number };

/**
 * Rodapé das listas: quantas linhas ver, o intervalo mostrado e a troca de página. Com `hrefFor`
 * navega pela URL (listas do servidor); com `onChange` troca o estado (listas no navegador).
 */
export function ListPagination({
  hrefFor,
  label,
  onChange,
  page,
  size,
  total,
}: {
  hrefFor?: (page: number, size: number) => string;
  label: string;
  onChange?: (target: Target) => void;
  page: number;
  size: number;
  total: number;
}) {
  // Até o menor tamanho não há o que paginar nem o que escolher.
  if (total <= defaultPageSize) return null;
  const totalPages = Math.ceil(total / size);
  const current = Math.min(page, totalPages);

  const control = (
    target: Target,
    content: React.ReactNode,
    props: { "aria-current"?: "true"; "aria-label"?: string },
  ) =>
    hrefFor ? (
      <Link {...props} href={hrefFor(target.page, target.size) as never}>
        {content}
      </Link>
    ) : (
      <button {...props} onClick={() => onChange?.(target)} type="button">
        {content}
      </button>
    );

  return (
    <nav aria-label={label} className="list-pagination">
      <div className="list-pagination__sizes">
        <span aria-hidden="true">Linhas</span>
        {pageSizes.map((option) => (
          <span key={option}>
            {control({ page: 1, size: option }, option, {
              "aria-current": option === size ? "true" : undefined,
              "aria-label": `Mostrar ${option} linhas por página`,
            })}
          </span>
        ))}
      </div>
      <p className="list-pagination__range">
        {(current - 1) * size + 1}–{Math.min(current * size, total)} de {total}
      </p>
      <div className="list-pagination__steps">
        {current > 1
          ? control(
              { page: current - 1, size },
              <Icon className="size-4 rotate-180" name="chevron-right" />,
              { "aria-label": "Página anterior" },
            )
          : null}
        <span>
          Página {current} de {totalPages}
        </span>
        {current < totalPages
          ? control({ page: current + 1, size }, <Icon className="size-4" name="chevron-right" />, {
              "aria-label": "Próxima página",
            })
          : null}
      </div>
    </nav>
  );
}
