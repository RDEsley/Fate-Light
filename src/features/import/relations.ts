import { formatDatePtBr } from "@/features/mvp/format";

import { withOrigins, type NormalizedWorkbook } from "./spreadsheet";
import type { ImportIssue } from "./types";

/** O que já existe no workspace e a planilha pode citar pelo nome. */
export type WorkspaceRecords = {
  clients: { id: string; name: string }[];
  /** Só as ativas: o import só liga registros a empresa/marca ativa. */
  entities: { client_id: string; display_name: string; id: string }[];
  services: { client_entity_id: string | null; client_id: string; name: string }[];
};

/**
 * Mesma comparação do import no banco, `lower(btrim())`, sem dobrar acento: "Jose" e "José" são
 * nomes diferentes lá, e a prévia não pode aprovar o que a gravação recusa.
 */
function identity(value: string) {
  return value.trim().toLowerCase();
}

/**
 * Pagamento registrado não pode estar no futuro: no painel, ele contaria dinheiro que ainda não
 * entrou. O banco recusa a linha de qualquer jeito; aqui o erro aponta a linha da planilha.
 */
function futurePaymentIssues(normalized: NormalizedWorkbook, today: string) {
  const rows = [
    ...withOrigins(normalized.payload.charges, normalized.origins.charges),
    ...withOrigins(normalized.payload.expenses, normalized.origins.expenses),
  ];
  return rows.flatMap(({ origin, record }): ImportIssue[] => {
    const paidOn = record.paidAt.slice(0, 10);
    if (record.status !== "paid" || !paidOn || paidOn <= today) return [];
    return [
      {
        field: "Data de pagamento",
        level: "error",
        message: `Pagamento em ${formatDatePtBr(paidOn)} está no futuro. Deixe pendente e dê baixa quando o dinheiro entrar.`,
        row: origin.row,
        sheet: origin.sheet,
      },
    ];
  });
}

/**
 * Confere os nomes de cliente e serviço que a planilha cita contra o workspace e contra as
 * próprias linhas do arquivo. Cada erro sai com a aba e a linha de onde o registro veio.
 */
export function relationIssues(
  normalized: NormalizedWorkbook,
  existing: WorkspaceRecords,
  today: string,
): ImportIssue[] {
  const issues = futurePaymentIssues(normalized, today);
  const { origins, payload } = normalized;

  const clientNames = new Map<string, string[]>();
  existing.clients.forEach((client) => {
    const normalizedName = identity(client.name);
    clientNames.set(normalizedName, [...(clientNames.get(normalizedName) ?? []), client.id]);
  });
  payload.clients.forEach((client) => {
    const normalizedName = identity(client.name);
    if (!clientNames.has(normalizedName)) clientNames.set(normalizedName, ["new"]);
  });
  const referencedClients = [
    ...withOrigins(payload.services, origins.services),
    ...withOrigins(payload.charges, origins.charges),
    ...withOrigins(payload.expenses, origins.expenses).filter(({ record }) => record.clientName),
    ...withOrigins(payload.domains, origins.domains),
    ...withOrigins(payload.entities, origins.entities),
  ];
  referencedClients.forEach(({ origin, record }) => {
    const matches = clientNames.get(identity(record.clientName)) ?? [];
    if (matches.length === 1) return;
    issues.push({
      field: "Cliente",
      level: "error",
      message:
        matches.length === 0
          ? `Cliente “${record.clientName}” não existe e não possui uma linha Tipo=Cliente no arquivo.`
          : `Há mais de um cliente chamado “${record.clientName}”. Renomeie ou consolide antes da importação.`,
      row: origin.row,
      sheet: origin.sheet,
    });
  });

  const clientNameById = new Map(existing.clients.map((client) => [client.id, client.name]));
  const entityKey = (clientName: string, entityName: string) =>
    `${identity(clientName)}|${identity(entityName)}`;
  const entityKeys = new Set(
    existing.entities.map((entity) =>
      entityKey(clientNameById.get(entity.client_id) ?? "", entity.display_name),
    ),
  );
  payload.entities.forEach((entity) =>
    entityKeys.add(entityKey(entity.clientName, entity.displayName)),
  );
  [
    ...withOrigins(payload.services, origins.services),
    ...withOrigins(payload.charges, origins.charges),
    ...withOrigins(payload.expenses, origins.expenses),
    ...withOrigins(payload.domains, origins.domains),
  ].forEach(({ origin, record }) => {
    if (!record.clientEntityName.trim()) return;
    if (entityKeys.has(entityKey(record.clientName, record.clientEntityName))) return;
    issues.push({
      field: "Empresa/Marca",
      level: "error",
      message: `Empresa/Marca “${record.clientEntityName}” não está ativa em ${record.clientName || "nenhum cliente"} nem tem linha Tipo=Empresa/Marca no arquivo.`,
      row: origin.row,
      sheet: origin.sheet,
    });
  });
  const entityNameById = new Map(
    existing.entities.map((entity) => [entity.id, entity.display_name]),
  );
  const serviceKey = (clientName: string, entityName: string, serviceName: string) =>
    `${identity(clientName)}|${identity(entityName)}|${identity(serviceName)}`;
  const serviceKeys = new Set(
    existing.services.map((service) =>
      serviceKey(
        clientNameById.get(service.client_id) ?? "",
        entityNameById.get(service.client_entity_id ?? "") ?? "",
        service.name,
      ),
    ),
  );
  payload.services.forEach((service) =>
    serviceKeys.add(serviceKey(service.clientName, service.clientEntityName, service.name)),
  );
  withOrigins(payload.charges, origins.charges).forEach(({ origin, record: charge }) => {
    if (
      charge.serviceName &&
      !serviceKeys.has(serviceKey(charge.clientName, charge.clientEntityName, charge.serviceName))
    ) {
      issues.push({
        field: "Serviço",
        level: "error",
        message: `Serviço “${charge.serviceName}” não foi encontrado para ${charge.clientName}.`,
        row: origin.row,
        sheet: origin.sheet,
      });
    }
  });
  return issues;
}
