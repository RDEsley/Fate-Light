"use client";

import { useState, type ReactNode } from "react";

import { Money } from "@/components/ui/money";
import { Icon } from "@/components/ui/icon";
import { SearchInput } from "@/components/ui/search-input";
import { RecordList } from "@/components/ui/record-row";

export type ChargeHistoryEntry = {
  id: string;
  /** Linha já pronta, renderizada no servidor. */
  node: ReactNode;
  /** Receita própria da cobrança, para o total do filtro. */
  revenue: number;
  /** Texto pesquisável (descrição e observações). */
  search: string;
  status: "cancelled" | "paid" | "pending";
  year: string;
};

const statusFilters = [
  ["all", "Todas"],
  ["paid", "Pagas"],
  ["pending", "Pendentes"],
  ["cancelled", "Canceladas"],
] as const;

type StatusFilter = (typeof statusFilters)[number][0];

/** Cliente antigo tem centenas de cobranças: a lista cresce aos poucos, não de uma vez. */
const pageSize = 25;

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * Tudo o que já foi cobrado deste cliente, na própria ficha. As linhas chegam prontas do
 * servidor; aqui só se escolhe o recorte — situação e ano — sem ir ao servidor de novo.
 */
export function ClientChargeHistory({
  columns,
  entries,
  head,
  hidden,
}: {
  columns: string;
  entries: ChargeHistoryEntry[];
  head: string[];
  /** Quantas cobranças mais antigas ficaram fora do limite carregado. */
  hidden: number;
}) {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [year, setYear] = useState("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const term = normalize(query.trim());
  const years = [...new Set(entries.map((entry) => entry.year))].sort().reverse();
  const visible = entries.filter(
    (entry) =>
      (status === "all" || entry.status === status) &&
      (year === "all" || entry.year === year) &&
      (!term || normalize(entry.search).includes(term)),
  );
  const shown = visible.slice(0, limit);
  const received = visible
    .filter((entry) => entry.status === "paid")
    .reduce((total, entry) => total + entry.revenue, 0);

  return (
    <>
      <div className="alert-toolbar">
        <label className="alert-search history-search">
          <span className="sr-only">Buscar no histórico</span>
          <Icon className="text-muted size-4 shrink-0" name="search" />
          <SearchInput
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(pageSize);
            }}
            placeholder="Buscar por descrição ou observação..."
            value={query}
          />
        </label>
        <div aria-label="Filtrar por situação" className="filter-pills" role="group">
          {statusFilters.map(([value, label]) => (
            <button
              aria-pressed={status === value}
              key={value}
              onClick={() => {
                setStatus(value);
                setLimit(pageSize);
              }}
              type="button"
            >
              {label}
              <span>
                {value === "all"
                  ? entries.length
                  : entries.filter((entry) => entry.status === value).length}
              </span>
            </button>
          ))}
        </div>
        {years.length > 1 ? (
          <div aria-label="Filtrar por ano" className="filter-pills" role="group">
            <button
              aria-pressed={year === "all"}
              onClick={() => {
                setYear("all");
                setLimit(pageSize);
              }}
              type="button"
            >
              Todos os anos
            </button>
            {years.map((value) => (
              <button
                aria-pressed={year === value}
                key={value}
                onClick={() => {
                  setYear(value);
                  setLimit(pageSize);
                }}
                type="button"
              >
                {value}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {visible.length ? (
        <>
          <RecordList columns={columns} head={head}>
            {shown.map((entry) => (
              <div className="contents" key={entry.id}>
                {entry.node}
              </div>
            ))}
          </RecordList>
          {visible.length > shown.length ? (
            <button
              className="button button--secondary button--small mt-3"
              onClick={() => setLimit((current) => current + pageSize)}
              type="button"
            >
              <Icon className="size-4" name="chevron-down" /> Mostrar mais{" "}
              {Math.min(pageSize, visible.length - shown.length)} de {visible.length - shown.length}
            </button>
          ) : null}
          <p className="text-muted mt-3 text-sm" role="status">
            {visible.length} {visible.length === 1 ? "cobrança" : "cobranças"} neste recorte ·
            recebido{" "}
            <strong className="text-foreground">
              <Money value={received} />
            </strong>
            {hidden ? ` · ${hidden} mais antigas não listadas` : ""}
          </p>
        </>
      ) : (
        <section className="empty-state">
          <span className="empty-state__icon">
            <Icon name="receipt" />
          </span>
          <strong>Nenhuma cobrança neste recorte</strong>
          <p>Troque a situação ou o ano para ver as demais.</p>
        </section>
      )}
    </>
  );
}
