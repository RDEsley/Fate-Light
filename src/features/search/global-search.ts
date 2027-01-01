import type { Route } from "next";

import { chargeSearchFilter } from "@/features/charges/list-request";
import { domainListRequest } from "@/features/domains/domain-list-request";
import {
  expenseListRequest,
  expenseSearchFilter,
  unfiltered,
} from "@/features/mvp/expense-list-request";
import { addDays, formatCurrency, formatDatePtBr } from "@/features/mvp/format";
import {
  appendIdInFilter,
  digitSearchParts,
  maximumIdsInFilter,
  textSearchOrFilter,
  textSearchParts,
} from "@/features/search/list-query";
import { findRelatedRecords } from "@/features/search/related-records";
import type { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { joinNames } from "@/lib/text/join-names";

type WorkspaceContext = Awaited<ReturnType<typeof requireWorkspaceContext>>;

export type SearchHit = {
  /** Valor em dinheiro já formatado: some com "Esconder valores". */
  amount?: string;
  detail: string;
  href: Route;
  id: string;
  title: string;
};

export type SearchGroup = {
  /** Lista da seção com a mesma busca; nulo quando ela não tem campo de busca. */
  allHref: Route | null;
  failed: boolean;
  hits: SearchHit[];
  key: "charges" | "clients" | "domains" | "expenses" | "products" | "services";
  total: number;
};

/** Poucos por assunto: a busca aponta o caminho, e "Ver todos" abre a lista completa. */
export const hitsPerGroup = 5;

const chargeStatus: Record<string, string> = {
  cancelled: "Cancelada",
  paid: "Paga",
  pending: "Pendente",
};

/**
 * Procura o termo em tudo o que o workspace cadastra, com os filtros de busca das próprias listas,
 * para o "Ver todos" abrir o que foi contado aqui. Uma consulta que falha não derruba as outras: o
 * grupo dela avisa.
 */
export async function globalSearch(
  context: Pick<WorkspaceContext, "supabase" | "workspaceId">,
  query: string,
  today: string,
): Promise<{ failed: boolean; groups: SearchGroup[]; truncated: boolean }> {
  const { supabase, workspaceId } = context;
  const related = await findRelatedRecords(supabase, workspaceId, query);
  const search = encodeURIComponent(query);

  const clientParts = [
    ...textSearchParts(["name", "trade_name", "email", "phone", "tax_id"], query),
    ...digitSearchParts(["phone", "tax_id"], query),
  ];
  appendIdInFilter(clientParts, "id", related.clientIds);
  if (related.entityIds.length) {
    // Buscar pela marca acha o cliente dono dela.
    const { data: entities } = await supabase
      .from("client_entities")
      .select("client_id")
      .eq("workspace_id", workspaceId)
      .in("id", related.entityIds.slice(0, maximumIdsInFilter));
    const owners = new Set((entities ?? []).map((entity) => entity.client_id));
    appendIdInFilter(clientParts, "id", [...owners]);
  }

  const [clients, charges, expenses, domains, services, products] = await Promise.all([
    supabase
      .from("clients")
      .select("id, name, trade_name, archived_at", { count: "exact" })
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .or(clientParts.join(","))
      .order("name")
      .order("id")
      .range(0, hitsPerGroup - 1),
    supabase
      .from("charges")
      .select(
        "id, description, due_date, gross_total, status, clients(name), client_entities(display_name), own_products(name)",
        { count: "exact" },
      )
      .eq("workspace_id", workspaceId)
      .or(chargeSearchFilter(query, related) ?? "id.is.null")
      // A mais recente primeiro: quem procura um nome costuma querer o último lançamento.
      .order("due_date", { ascending: false, nullsFirst: true })
      .order("id")
      .range(0, hitsPerGroup - 1),
    expenseListRequest(
      context,
      {
        ...unfiltered,
        nextWeek: addDays(today, 7),
        search: expenseSearchFilter(query, related),
        today,
      },
      null,
    ).range(0, hitsPerGroup - 1),
    domainListRequest(
      context,
      { clientId: null, entityId: null, query, related, state: "all", today },
      { count: true },
    )
      .order("id")
      .range(0, hitsPerGroup - 1),
    supabase
      .from("services")
      .select("id, name, description, default_price", { count: "exact" })
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .or(textSearchOrFilter(["name", "description"], query))
      .order("name")
      .range(0, hitsPerGroup - 1),
    supabase
      .from("own_products")
      .select("id, name", { count: "exact" })
      .eq("workspace_id", workspaceId)
      .or(textSearchOrFilter(["name"], query))
      .order("name")
      .range(0, hitsPerGroup - 1),
  ]);

  const groups: SearchGroup[] = [
    {
      allHref: `/clientes?q=${search}` as Route,
      failed: Boolean(clients.error),
      hits: (clients.data ?? []).map((client) => ({
        detail: joinNames([client.trade_name], client.name) || "Cliente",
        href: `/clientes/${client.id}` as Route,
        id: client.id,
        title: client.name,
      })),
      key: "clients",
      total: clients.count ?? 0,
    },
    {
      allHref: `/cobrancas?q=${search}` as Route,
      failed: Boolean(charges.error),
      hits: (charges.data ?? []).map((charge) => ({
        amount: formatCurrency(charge.gross_total),
        detail: joinNames(
          [
            charge.clients?.name ?? charge.own_products?.name,
            charge.client_entities?.display_name,
            charge.due_date ? formatDatePtBr(charge.due_date) : "Sem data",
            chargeStatus[charge.status],
          ],
          charge.description,
        ),
        href: `/cobrancas?focus=${charge.id}` as Route,
        id: charge.id,
        title: charge.description,
      })),
      key: "charges",
      total: charges.count ?? 0,
    },
    {
      allHref: `/despesas?q=${search}` as Route,
      failed: Boolean(expenses.error),
      hits: (expenses.data ?? []).map((expense) => ({
        amount: formatCurrency(expense.amount),
        detail: joinNames(
          [
            expense.clients?.name,
            expense.client_entities?.display_name,
            formatDatePtBr(expense.due_date),
            expense.status === "paid" ? "Paga" : "A pagar",
          ],
          expense.description,
        ),
        href: `/despesas?focus=${expense.id}` as Route,
        id: expense.id,
        title: expense.description,
      })),
      key: "expenses",
      total: expenses.count ?? 0,
    },
    {
      allHref: `/dominios?q=${search}` as Route,
      failed: Boolean(domains.error),
      hits: (domains.data ?? []).map((domain) => ({
        detail: joinNames([
          domain.clients?.name ?? "Domínio da empresa",
          domain.client_entities?.display_name,
          `expira em ${formatDatePtBr(domain.expires_on)}`,
        ]),
        href: `/dominios?focus=${domain.id}` as Route,
        id: domain.id,
        title: domain.domain,
      })),
      key: "domains",
      total: domains.count ?? 0,
    },
    {
      allHref: `/servicos?q=${search}&state=all` as Route,
      failed: Boolean(services.error),
      hits: (services.data ?? []).map((service) => ({
        detail: service.description || "Serviço do catálogo",
        href: `/servicos?q=${encodeURIComponent(service.name)}&state=all` as Route,
        id: service.id,
        title: service.name,
      })),
      key: "services",
      total: services.count ?? 0,
    },
    {
      allHref: null,
      failed: Boolean(products.error),
      hits: (products.data ?? []).map((product) => ({
        detail: "Produto próprio",
        href: `/produtos/${product.id}` as Route,
        id: product.id,
        title: product.name,
      })),
      key: "products",
      total: products.count ?? 0,
    },
  ];
  return { failed: related.failed, groups, truncated: related.truncated };
}
