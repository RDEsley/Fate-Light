import { Icon } from "@/components/ui/icon";
import { maximumIdsInFilter } from "@/features/search/list-query";

/**
 * Aviso de busca incompleta: ampla demais (só os primeiros clientes/empresas entraram no
 * filtro) ou com parte das consultas falhando. Lista menor sem aviso parecia resposta certa.
 */
export function SearchTruncatedNote({
  failed = false,
  query,
}: {
  failed?: boolean;
  query: string;
}) {
  return (
    <aside className="helper-note mb-4" role="status">
      <Icon className="size-4" name="info" />
      <span>
        {failed
          ? `Não consegui conferir clientes e empresas que combinam com “${query}”. Registros ligados a eles podem estar faltando; tente buscar de novo.`
          : `Muitos clientes ou empresas combinam com “${query}”. A busca considerou os ${maximumIdsInFilter} primeiros; use um termo mais específico para ver o restante.`}
      </span>
    </aside>
  );
}
