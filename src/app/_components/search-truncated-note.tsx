import { Icon } from "@/components/ui/icon";
import { maximumIdsInFilter } from "@/features/search/list-query";

/** Aviso de busca ampla demais: só os primeiros clientes/empresas encontrados entraram no filtro. */
export function SearchTruncatedNote({ query }: { query: string }) {
  return (
    <aside className="helper-note mb-4" role="status">
      <Icon className="size-4" name="info" />
      <span>
        Muitos clientes ou empresas combinam com “{query}”. A busca considerou os{" "}
        {maximumIdsInFilter} primeiros; use um termo mais específico para ver o restante.
      </span>
    </aside>
  );
}
