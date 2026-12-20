import type { CellValue, Sheet } from "read-excel-file/node";

import type { ImportEntityRow, ImportIssue, ImportPayload, ImportRowOrigin } from "./types";

type SheetRow = Array<CellValue | null>;

/** De que aba e linha saiu cada registro, na mesma ordem das listas de `ImportPayload`. */
export type ImportOrigins = Record<keyof ImportPayload, ImportRowOrigin[]>;

export type NormalizedWorkbook = {
  entities: ImportEntityRow[];
  issues: ImportIssue[];
  legacy: boolean;
  origins: ImportOrigins;
  payload: ImportPayload;
  rowCount: number;
};

const payloadKeys = [
  "charges",
  "clients",
  "domains",
  "entities",
  "expenses",
  "services",
] as const satisfies readonly (keyof ImportPayload)[];

const unknownOrigin: ImportRowOrigin = { row: 1, sheet: "Arquivo" };

/**
 * Junta cada registro à linha da planilha de onde ele saiu. A validação feita depois da
 * leitura (relacionamentos, pagamento no futuro, duplicados) precisa apontar essa linha: a
 * posição do registro na lista do seu tipo não diz nada a quem vai corrigir o arquivo.
 */
export function withOrigins<T>(records: T[], origins: ImportRowOrigin[]) {
  return records.map((record, index) => ({ origin: origins[index] ?? unknownOrigin, record }));
}

/**
 * Percorre as linhas de dados de uma aba e anota a origem de todo registro que a linha criou,
 * sem que cada tipo de linha precise lembrar de fazer isso.
 */
function forEachDataRow(
  sheet: Sheet,
  payload: ImportPayload,
  origins: ImportOrigins,
  visit: (row: SheetRow, sourceRow: number) => void,
) {
  sheet.data.slice(1).forEach((row, index) => {
    const sourceRow = index + 2;
    const before = payloadKeys.map((name) => payload[name].length);
    visit(row, sourceRow);
    payloadKeys.forEach((name, position) => {
      for (let added = before[position] ?? 0; added < payload[name].length; added += 1) {
        origins[name].push({ row: sourceRow, sheet: sheet.sheet });
      }
    });
  });
}

const emptyPayload = (): ImportPayload => ({
  charges: [],
  clients: [],
  domains: [],
  entities: [],
  expenses: [],
  services: [],
});

function key(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function text(value: unknown) {
  return String(value ?? "").trim();
}

function buildHeaders(row: SheetRow) {
  const headers = new Map<string, number>();
  row.forEach((cell, index) => {
    const normalized = key(cell);
    if (normalized && !headers.has(normalized)) headers.set(normalized, index);
  });
  return headers;
}

function value(row: SheetRow, headers: Map<string, number>, aliases: string[]) {
  for (const alias of aliases) {
    const index = headers.get(key(alias));
    if (index !== undefined) return row[index] ?? null;
  }
  return null;
}

function issue(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  message: string,
  field?: string,
  level: ImportIssue["level"] = "error",
) {
  issues.push({ field, level, message, row, sheet });
}

/** Dia que existe no calendário: 31/02 tem de virar aviso na prévia, não erro ao gravar. */
function civilDate(year: string, month: string, day: string) {
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const value = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return date.toISOString().slice(0, 10) === value ? value : "";
}

function dateValue(input: unknown) {
  if (input instanceof Date && !Number.isNaN(input.valueOf())) {
    return [input.getUTCFullYear(), input.getUTCMonth() + 1, input.getUTCDate()]
      .map((part, index) => String(part).padStart(index ? 2 : 4, "0"))
      .join("-");
  }
  if (typeof input === "number" && Number.isFinite(input)) {
    const epoch = Date.UTC(1899, 11, 30);
    return dateValue(new Date(epoch + Math.round(input) * 86_400_000));
  }
  const raw = text(input);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (iso) return civilDate(iso[1], iso[2], iso[3]);
  const brazilian = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(raw);
  if (brazilian) return civilDate(brazilian[3], brazilian[2], brazilian[1]);
  return "";
}

function moneyValue(input: unknown) {
  if (typeof input === "number" && Number.isFinite(input)) return Math.abs(input).toFixed(2);
  const raw = text(input).replace(/R\$/gi, "").replace(/\s/g, "");
  if (!raw) return "0.00";
  // "1.000" é mil reais: dinheiro tem duas casas, então grupos de três são milhar. Com os dois
  // sinais presentes, o último é o decimal ("1.000,50" e "1,000.50").
  const decimal = raw.lastIndexOf(",") > raw.lastIndexOf(".") ? "," : ".";
  const grouped = /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(raw);
  const normalized = grouped
    ? raw.replaceAll(".", "")
    : raw.replaceAll(decimal === "," ? "." : ",", "").replace(decimal, ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.abs(parsed).toFixed(2) : "";
}

const negativeAmountMessage =
  "Valor negativo não é aceito. Desconto ou crédito entra como valor menor, não com sinal.";
const revenueColumns = ["Receita própria", "Receita propria", "Company Revenue"];
const mediaColumns = ["Verba de mídia", "Verba de midia", "Media Budget"];
const feeColumns = ["Adicional", "Additional Fee"];

/**
 * `moneyValue` guarda só o módulo, então o sinal é conferido aqui. Receita negativa lida como
 * positiva cobraria do cliente o que na planilha era um crédito: o importador não pode tomar
 * essa decisão calado.
 */
function hasNegativeAmount(row: SheetRow, headers: Map<string, number>, columns: string[][]) {
  return columns.some((aliases) => {
    const input = value(row, headers, aliases);
    if (typeof input === "number") return input < 0;
    return text(input).replace(/R\$/gi, "").replace(/\s/g, "").startsWith("-");
  });
}

function booleanValue(input: unknown) {
  if (typeof input === "boolean") return input;
  return ["1", "sim", "s", "true", "yes", "y"].includes(key(input));
}

/** Sinônimos aceitos na coluna Status de clientes, incluindo as situações novas. */
const clientStatusAliases: Record<string, ImportPayload["clients"][number]["status"]> = {
  ativa: "active",
  ativo: "active",
  active: "active",
  inativa: "inactive",
  inativo: "inactive",
  inactive: "inactive",
  orcamento: "budget",
  orçamento: "budget",
  budget: "budget",
  proposta: "budget",
  pendente: "pending",
  pending: "pending",
  "lista negra": "blacklist",
  listanegra: "blacklist",
  blacklist: "blacklist",
  bloqueado: "blacklist",
};

function statusValue(input: unknown, kind: "client"): ImportPayload["clients"][number]["status"];
function statusValue(input: unknown, kind: "financial"): "pending" | "paid" | "cancelled";
function statusValue(input: unknown, kind: "client" | "financial") {
  const normalized = key(input);
  if (kind === "client") return clientStatusAliases[normalized] ?? "active";
  if (["paid", "pago", "paga"].includes(normalized)) return "paid";
  if (["cancelled", "canceled", "cancelado", "cancelada"].includes(normalized)) return "cancelled";
  return "pending";
}

const monthlyBillingWords = ["mensal", "monthly", "recorrente"];
const singleBillingWords = ["", "single", "unica", "unico", "uma unica vez", "avulsa", "avulso"];

/**
 * A planilha só cria serviço mensal ou de cobrança única. Outra frequência ("Anual") entrava como
 * única sem dizer nada, e o serviço deixava de cobrar os ciclos seguintes.
 */
function billingTypeValue(
  issues: ImportIssue[],
  sheet: string,
  sourceRow: number,
  input: unknown,
): ImportPayload["services"][number]["billingType"] {
  const normalized = key(input);
  if (monthlyBillingWords.includes(normalized)) return "monthly";
  if (!singleBillingWords.includes(normalized)) {
    issue(
      issues,
      sheet,
      sourceRow,
      `Tipo de cobrança "${text(input)}" não é aceito na planilha: importado como cobrança única. Ajuste a frequência na ficha do cliente.`,
      "Tipo de cobrança",
      "warning",
    );
  }
  return "single";
}

const pendingStatusWords = ["", "pending", "pendente", "aberto", "aberta", "em aberto", "a pagar"];

/**
 * Situação financeira lida e os avisos dela. Palavra desconhecida vira pendente, mas com aviso:
 * a importação não decide em silêncio que algo foi pago ou não. Data de pagamento só vale para
 * o que está pago; no resto ela é descartada, também com aviso (o banco exige as duas juntas).
 */
function financialStatus(
  issues: ImportIssue[],
  sheet: string,
  sourceRow: number,
  rawStatus: unknown,
  paidOn: string,
) {
  const status = statusValue(rawStatus, "financial");
  if (status === "pending" && !pendingStatusWords.includes(key(rawStatus))) {
    issue(
      issues,
      sheet,
      sourceRow,
      `Status "${text(rawStatus)}" não reconhecido: importado como pendente. Use Pendente, Pago ou Cancelado.`,
      "Status",
      "warning",
    );
  }
  if (status !== "paid" && paidOn) {
    issue(
      issues,
      sheet,
      sourceRow,
      "Data de pagamento ignorada: só vale com status Pago.",
      "Data de pagamento",
      "warning",
    );
  }
  return { paidAt: status === "paid" && paidOn ? `${paidOn}T12:00:00.000Z` : "", status };
}

/** Host do domínio colado com protocolo ou caminho. */
function domainHost(input: string) {
  return (
    input
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .split("/")[0] ?? ""
  );
}

/** Mesma regra do banco: o que a prévia aceita, o import grava. */
function validDomain(host: string) {
  return /^[a-z0-9]([a-z0-9.-]{1,251}[a-z0-9])?$/.test(host);
}

/** Aceita o site colado de qualquer jeito e guarda só o host. */
function websiteValue(input: unknown) {
  const raw = text(input)
    .toLowerCase()
    .replace(/^https?:\/\//, "");
  const host = raw.split("/")[0] ?? "";
  return /^[a-z0-9]([a-z0-9.-]{1,251}[a-z0-9])?$/.test(host) ? host : "";
}

const categoryValues: ImportPayload["expenses"][number]["category"][] = [
  "tools",
  "artificial_intelligence",
  "agents",
  "staff_contractors",
  "domains",
  "hosting",
  "software",
  "marketing",
  "other",
];

function categoryValue(input: unknown) {
  const normalized = key(input).replace(/ /g, "_");
  const aliases: Record<string, ImportPayload["expenses"][number]["category"]> = {
    agentes: "agents",
    dominios: "domains",
    ferramentas: "tools",
    hospedagem: "hosting",
    ia: "artificial_intelligence",
    outros: "other",
    pessoal: "staff_contractors",
  };
  return categoryValues.includes(normalized as ImportPayload["expenses"][number]["category"])
    ? (normalized as ImportPayload["expenses"][number]["category"])
    : (aliases[normalized] ?? "other");
}

function validateText(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  field: string,
  input: string,
  minimum: number,
  maximum: number,
) {
  if (input.length < minimum || input.length > maximum) {
    issue(issues, sheet, row, `${field} deve ter entre ${minimum} e ${maximum} caracteres.`, field);
    return false;
  }
  return true;
}

/** Tipos de empresa/marca aceitos na planilha, em português e em inglês. */
const entityTypeAliases: Record<string, ImportEntityRow["entityType"]> = {
  brand: "brand",
  company: "company",
  empresa: "company",
  marca: "brand",
  other: "other",
  outro: "other",
  outros: "other",
  project: "project",
  projeto: "project",
};

function parseCanonicalSheet(
  sheet: Sheet,
  payload: ImportPayload,
  origins: ImportOrigins,
  issues: ImportIssue[],
) {
  const headers = buildHeaders(sheet.data[0] ?? []);
  const entities = payload.entities;
  forEachDataRow(sheet, payload, origins, (row, sourceRow) => {
    if (row.every((cell) => cell === null || text(cell) === "")) return;
    const type = key(value(row, headers, ["Tipo", "Type"]));
    const clientName = text(value(row, headers, ["Cliente", "Client"]));
    const clientEntityName = text(value(row, headers, ["Empresa/Marca", "Entity"]));
    const notes = text(value(row, headers, ["Observações", "Observacoes", "Notes"]));

    if (!type) {
      issue(issues, sheet.sheet, sourceRow, "Informe o Tipo da linha.", "Tipo");
      return;
    }
    // Despesa da própria empresa não tem cliente; nas demais, linha sem cliente é erro, e não
    // uma linha que some sem aviso.
    const companyExpense =
      ["despesa", "expense"].includes(type) && !clientName && !clientEntityName;
    if (
      !companyExpense &&
      !validateText(issues, sheet.sheet, sourceRow, "Cliente", clientName, 2, 160)
    )
      return;

    if (["cliente", "client"].includes(type)) {
      const email = text(value(row, headers, ["Email", "E-mail"])).toLowerCase();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        issue(issues, sheet.sheet, sourceRow, "E-mail inválido.", "Email");
      }
      const rawWebsite = text(value(row, headers, ["Site", "Website", "URL"]));
      const website = websiteValue(rawWebsite);
      if (rawWebsite && !website) {
        issue(
          issues,
          sheet.sheet,
          sourceRow,
          "Site ignorado por formato inválido.",
          "Site",
          "warning",
        );
      }
      payload.clients.push({
        companyName: text(value(row, headers, ["Empresa", "Company"])),
        email,
        name: clientName,
        notes,
        phone: text(value(row, headers, ["Telefone", "Phone"])),
        status: statusValue(value(row, headers, ["Status"]), "client"),
        website,
      });
      return;
    }

    // Linha nova de v0.8.0. A coluna Empresa continua significando nome fantasia nas linhas
    // de cliente; só aqui ela vira o nome da empresa/marca filha, então planilha antiga
    // importa exatamente como antes.
    if (["empresa marca", "entidade", "entity"].includes(type)) {
      const displayName =
        text(value(row, headers, ["Empresa/Marca", "Empresa", "Marca", "Nome", "Entity"])) ||
        clientName;
      if (!validateText(issues, sheet.sheet, sourceRow, "Empresa/Marca", displayName, 2, 160))
        return;
      entities.push({
        clientName,
        displayName,
        entityType:
          entityTypeAliases[key(value(row, headers, ["Tipo de empresa", "Entity Type"]))] ??
          "company",
        notes,
      });
      return;
    }

    if (["servico", "service"].includes(type)) {
      const name = text(value(row, headers, ["Serviço", "Servico", "Service"]));
      const startDate = dateValue(
        value(row, headers, ["Data inicial", "Data de início", "Start Date"]),
      );
      const nextDueDate = dateValue(
        value(row, headers, ["Próximo vencimento", "Proximo vencimento", "Next Due Date"]),
      );
      const companyRevenue = moneyValue(value(row, headers, revenueColumns));
      const mediaBudget = moneyValue(value(row, headers, mediaColumns));
      const additionalFee = moneyValue(value(row, headers, feeColumns));
      if (!validateText(issues, sheet.sheet, sourceRow, "Serviço", name, 2, 120)) return;
      if (hasNegativeAmount(row, headers, [revenueColumns, mediaColumns, feeColumns]))
        issue(issues, sheet.sheet, sourceRow, negativeAmountMessage, "Valores");
      if (!startDate)
        issue(issues, sheet.sheet, sourceRow, "Data inicial inválida.", "Data inicial");
      if (nextDueDate && startDate && nextDueDate < startDate) {
        issue(
          issues,
          sheet.sheet,
          sourceRow,
          "O próximo vencimento não pode anteceder a data inicial.",
          "Próximo vencimento",
        );
      }
      if (![companyRevenue, mediaBudget, additionalFee].every(Boolean)) {
        issue(issues, sheet.sheet, sourceRow, "Há um valor monetário inválido.", "Valores");
      }
      payload.services.push({
        additionalFee,
        billingType: billingTypeValue(
          issues,
          sheet.sheet,
          sourceRow,
          value(row, headers, ["Tipo de cobrança", "Tipo de cobranca", "Billing Type"]),
        ),
        clientName,
        clientEntityName,
        companyRevenue,
        description: text(value(row, headers, ["Descrição", "Descricao", "Description"])),
        mediaBudget,
        name,
        nextDueDate,
        notes,
        startDate,
      });
      return;
    }

    if (["cobranca", "charge"].includes(type)) {
      const description = text(value(row, headers, ["Descrição", "Descricao", "Description"]));
      const dueDate = dateValue(value(row, headers, ["Vencimento", "Due Date"]));
      const companyRevenue = moneyValue(value(row, headers, revenueColumns));
      const mediaBudget = moneyValue(value(row, headers, mediaColumns));
      const additionalFee = moneyValue(value(row, headers, feeColumns));
      const paidOn = dateValue(value(row, headers, ["Data de pagamento", "Paid At"]));
      const { paidAt, status } = financialStatus(
        issues,
        sheet.sheet,
        sourceRow,
        value(row, headers, ["Status"]),
        paidOn,
      );
      if (!validateText(issues, sheet.sheet, sourceRow, "Descrição", description, 2, 200)) return;
      if (!dueDate) issue(issues, sheet.sheet, sourceRow, "Vencimento inválido.", "Vencimento");
      if (hasNegativeAmount(row, headers, [revenueColumns, mediaColumns, feeColumns]))
        issue(issues, sheet.sheet, sourceRow, negativeAmountMessage, "Valores");
      if (
        [companyRevenue, mediaBudget, additionalFee].some((amount) => !amount) ||
        Number(companyRevenue) + Number(mediaBudget) + Number(additionalFee) <= 0
      ) {
        issue(
          issues,
          sheet.sheet,
          sourceRow,
          "A cobrança precisa ter valor total maior que zero.",
          "Valores",
        );
      }
      if (status === "paid" && !paidOn)
        issue(
          issues,
          sheet.sheet,
          sourceRow,
          "Cobrança paga exige data de pagamento.",
          "Data de pagamento",
        );
      payload.charges.push({
        additionalFee,
        clientName,
        clientEntityName,
        companyRevenue,
        description,
        dueDate,
        mediaBudget,
        notes,
        paidAt,
        paymentMethod: text(value(row, headers, ["Forma de pagamento", "Payment Method"])),
        serviceName: text(value(row, headers, ["Serviço", "Servico", "Service"])),
        status,
      });
      return;
    }

    if (["despesa", "expense"].includes(type)) {
      const description = text(value(row, headers, ["Descrição", "Descricao", "Description"]));
      const amount = moneyValue(value(row, headers, ["Valor", "Amount"]));
      const dueDate = dateValue(value(row, headers, ["Vencimento", "Due Date"]));
      const paidOn = dateValue(value(row, headers, ["Data de pagamento", "Paid At"]));
      const { paidAt, status } = financialStatus(
        issues,
        sheet.sheet,
        sourceRow,
        value(row, headers, ["Status"]),
        paidOn,
      );
      if (!validateText(issues, sheet.sheet, sourceRow, "Descrição", description, 2, 200)) return;
      if (!amount || Number(amount) <= 0)
        issue(issues, sheet.sheet, sourceRow, "Valor da despesa inválido.", "Valor");
      // Planilha financeira costuma trazer saída com sinal de menos; despesa é sempre saída.
      else if (hasNegativeAmount(row, headers, [["Valor", "Amount"]]))
        issue(
          issues,
          sheet.sheet,
          sourceRow,
          "Valor negativo lido como despesa positiva.",
          "Valor",
          "warning",
        );
      if (!dueDate) issue(issues, sheet.sheet, sourceRow, "Vencimento inválido.", "Vencimento");
      if (status === "cancelled")
        issue(
          issues,
          sheet.sheet,
          sourceRow,
          "Despesa não tem status Cancelada: remova a linha ou use Pendente ou Pago.",
          "Status",
        );
      if (status === "paid" && !paidOn)
        issue(
          issues,
          sheet.sheet,
          sourceRow,
          "Despesa paga exige data de pagamento.",
          "Data de pagamento",
        );
      payload.expenses.push({
        amount,
        category: categoryValue(value(row, headers, ["Categoria", "Category"])),
        clientName,
        clientEntityName,
        description,
        dueDate,
        expenseType: ["fixa", "fixed"].includes(
          key(value(row, headers, ["Tipo de despesa", "Expense Type"])),
        )
          ? "fixed"
          : "variable",
        notes,
        paidAt,
        status: status === "paid" ? "paid" : "pending",
      });
      return;
    }

    if (["dominio", "domain"].includes(type)) {
      const domain = domainHost(text(value(row, headers, ["Domínio", "Dominio", "Domain"])));
      const expiresOn = dateValue(value(row, headers, ["Expiração", "Expiracao", "Expiration"]));
      if (!validDomain(domain))
        issue(issues, sheet.sheet, sourceRow, "Domínio inválido.", "Domínio");
      if (!expiresOn)
        issue(issues, sheet.sheet, sourceRow, "Data de expiração inválida.", "Expiração");
      const rawCost = value(row, headers, ["Custo", "Cost"]);
      if (text(rawCost) && !moneyValue(rawCost))
        issue(issues, sheet.sheet, sourceRow, "Custo ilegível: confira o valor.", "Custo");
      payload.domains.push({
        autoRenew: booleanValue(
          value(row, headers, ["Renovação automática", "Renovacao automatica", "Auto Renew"]),
        ),
        clientName,
        clientEntityName,
        cost: moneyValue(rawCost) || "",
        domain,
        expiresOn,
        notes,
        paymentResponsibility:
          text(
            value(row, headers, [
              "Responsável pelo pagamento",
              "Responsavel pelo pagamento",
              "Payment Responsibility",
            ]),
          ) || "Empresa",
        registrar: text(value(row, headers, ["Registrador", "Registrar"])),
      });
      return;
    }

    issue(
      issues,
      sheet.sheet,
      sourceRow,
      `Tipo “${text(value(row, headers, ["Tipo", "Type"]))}” não reconhecido.`,
      "Tipo",
    );
  });
}

function parseLegacySheet(
  sheet: Sheet,
  payload: ImportPayload,
  origins: ImportOrigins,
  issues: ImportIssue[],
) {
  const headers = buildHeaders(sheet.data[0] ?? []);
  issue(
    issues,
    sheet.sheet,
    1,
    "Formato legado reconhecido. Planning Value e Mens/ ADS serão tratados como receita própria; totais calculados serão recalculados.",
    undefined,
    "warning",
  );
  forEachDataRow(sheet, payload, origins, (row, sourceRow) => {
    if (row.every((cell) => cell === null || text(cell) === "")) return;
    const clientName = text(value(row, headers, ["Client"]));
    if (!clientName) {
      issue(
        issues,
        sheet.sheet,
        sourceRow,
        "Linha legada ignorada porque não possui Client.",
        "Client",
        "warning",
      );
      return;
    }
    if (!payload.clients.some((client) => key(client.name) === key(clientName))) {
      payload.clients.push({
        companyName: "",
        email: "",
        name: clientName,
        notes: "Importado da planilha legada.",
        phone: "",
        status: "active",
        website: "",
      });
    }
    const startDate = dateValue(value(row, headers, ["Start Date"]));
    const nextMonthly = dateValue(value(row, headers, ["Next pay/ mens/"]));
    const nextAds = dateValue(value(row, headers, ["Next pay/ ADS"]));
    const paymentType = key(value(row, headers, ["Payment type"]));
    const development = text(value(row, headers, ["Service DEV"]));
    const serviceValue = moneyValue(value(row, headers, ["Service Value"]));
    const monthlyValue = moneyValue(value(row, headers, ["Mens/ value"]));
    const ads = text(value(row, headers, ["Service ADS"])) || "Gestão de Ads";
    const planning = moneyValue(value(row, headers, ["Planning Value"]));
    const monthlyAds = moneyValue(value(row, headers, ["Mens/ ADS"]));

    const addLegacyService = (
      name: string,
      amount: string,
      billingType: "monthly" | "single",
      nextDueDate: string,
    ) => {
      if (!name || Number(amount) <= 0) return;
      if (!startDate) {
        issue(
          issues,
          sheet.sheet,
          sourceRow,
          `O serviço “${name}” exige Start Date válida.`,
          "Start Date",
        );
        return;
      }
      payload.services.push({
        additionalFee: "0.00",
        billingType,
        clientName,
        clientEntityName: "",
        companyRevenue: amount,
        description: "Migrado da planilha legada.",
        mediaBudget: "0.00",
        name,
        nextDueDate,
        notes: "Revise a classificação após importar.",
        startDate,
      });
      if (nextDueDate) {
        payload.charges.push({
          additionalFee: "0.00",
          clientName,
          clientEntityName: "",
          companyRevenue: amount,
          description: name,
          dueDate: nextDueDate,
          mediaBudget: "0.00",
          notes: "Próxima cobrança criada a partir da planilha legada.",
          paidAt: "",
          paymentMethod: "",
          serviceName: name,
          status: "pending",
        });
      }
    };

    addLegacyService(
      development,
      serviceValue,
      paymentType.includes("mens") ? "monthly" : "single",
      nextMonthly,
    );
    addLegacyService("Mensalidade de site", monthlyValue, "monthly", nextMonthly);
    addLegacyService(`${ads} · Planejamento`, planning, "single", nextAds);
    addLegacyService(`${ads} · Gestão mensal`, monthlyAds, "monthly", nextAds);

    const expense = moneyValue(value(row, headers, ["Expenses"]));
    if (Number(expense) > 0) {
      const dueDate = nextMonthly || nextAds || startDate;
      if (dueDate) {
        payload.expenses.push({
          amount: expense,
          category: "other",
          clientName,
          clientEntityName: "",
          description: `Despesa legada · ${clientName}`,
          dueDate,
          expenseType: "variable",
          notes: "Categoria e vencimento inferidos; revise após importar.",
          paidAt: "",
          status: "pending",
        });
        issue(
          issues,
          sheet.sheet,
          sourceRow,
          "Despesa normalizada para valor positivo, categoria Outros e status Pendente.",
          "Expenses",
          "warning",
        );
      } else {
        issue(
          issues,
          sheet.sheet,
          sourceRow,
          "Expenses não pôde ser importada sem uma data de referência.",
          "Expenses",
        );
      }
    }

    const expiresOn = dateValue(value(row, headers, ["DOMAIN EXPIRATION"]));
    const domain = text(value(row, headers, ["Domain", "Domínio", "Dominio"]));
    if (expiresOn && !domain) {
      issue(
        issues,
        sheet.sheet,
        sourceRow,
        "A expiração do domínio foi reconhecida, mas a planilha não possui o nome do domínio. Adicione uma coluna Domain para importá-lo.",
        "DOMAIN EXPIRATION",
        "warning",
      );
    } else if (expiresOn && domain) {
      const host = domainHost(domain);
      if (!validDomain(host)) issue(issues, sheet.sheet, sourceRow, "Domínio inválido.", "Domain");
      payload.domains.push({
        autoRenew: false,
        clientName,
        clientEntityName: "",
        cost: "",
        domain: host,
        expiresOn,
        notes: "Importado da planilha legada.",
        paymentResponsibility: "Empresa",
        registrar: "",
      });
    }
  });
}

function checkDuplicates(payload: ImportPayload, origins: ImportOrigins, issues: ImportIssue[]) {
  const seen = new Set<string>();
  withOrigins(payload.clients, origins.clients).forEach(({ origin, record: client }) => {
    const identifier = key(client.name);
    if (seen.has(identifier))
      issue(
        issues,
        origin.sheet,
        origin.row,
        `Cliente duplicado no arquivo: ${client.name}.`,
        "Cliente",
      );
    seen.add(identifier);
  });
}

export function normalizeWorkbook(sheets: Sheet[]): NormalizedWorkbook {
  const payload = emptyPayload();
  const entities: ImportEntityRow[] = payload.entities;
  const origins: ImportOrigins = {
    charges: [],
    clients: [],
    domains: [],
    entities: [],
    expenses: [],
    services: [],
  };
  const issues: ImportIssue[] = [];
  let legacy = false;
  let recognized = false;

  for (const sheet of sheets) {
    const headers = buildHeaders(sheet.data[0] ?? []);
    if (headers.has("tipo") || headers.has("type")) {
      recognized = true;
      parseCanonicalSheet(sheet, payload, origins, issues);
      continue;
    }
    if (headers.has("client") && headers.has("start date") && headers.has("service dev")) {
      recognized = true;
      legacy = true;
      parseLegacySheet(sheet, payload, origins, issues);
    }
  }

  if (!recognized) {
    issue(
      issues,
      "Arquivo",
      1,
      "Nenhuma aba reconhecida. Use a coluna Tipo do modelo Fate Light ou os 18 cabeçalhos da planilha legada.",
    );
  }
  checkDuplicates(payload, origins, issues);
  const rowCount = Object.values(payload).reduce((total, rows) => total + rows.length, 0);
  if (rowCount > 1000)
    issue(issues, "Arquivo", 1, "O lote excede o limite de 1.000 registros. Divida a planilha.");
  if (rowCount === 0 && !issues.some(({ level }) => level === "error"))
    issue(issues, "Arquivo", 1, "Nenhum registro importável foi encontrado.");
  return { entities, issues, legacy, origins, payload, rowCount };
}

/**
 * Texto de um CSV. O Excel em português salva "CSV" em ANSI (Windows-1252), que lido como UTF-8
 * troca cada acento por "�" e deixa de reconhecer colunas como "Descrição".
 */
export function decodeCsv(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Separador do cabeçalho: vírgula no padrão, ponto e vírgula no Excel em português, ou tab. */
function csvDelimiter(content: string) {
  const header = content
    .trimStart()
    .split(/[\r\n]/, 1)[0]
    .replace(/"[^"]*"/g, "");
  const count = (delimiter: string) => header.split(delimiter).length;
  return [",", ";", "\t"].reduce((best, next) => (count(next) > count(best) ? next : best));
}

function isBlankRow(row: SheetRow) {
  return !row.some((entry) => text(entry));
}

export function parseCsv(source: string): Sheet[] {
  const content = source.replace(/^\uFEFF/, "");
  const delimiter = csvDelimiter(content);
  const rows: SheetRow[] = [];
  let row: SheetRow = [];
  let cell = "";
  let quoted = false;
  // Linha em branco no meio do arquivo continua ocupando o seu n\u00FAmero, como no .xlsx: sem
  // ela, todo aviso da pr\u00E9via depois de uma linha vazia apontava a linha errada. S\u00F3 o que
  // vem antes do cabe\u00E7alho e depois do \u00FAltimo registro fica de fora.
  const keep = (complete: SheetRow) => {
    if (rows.length || !isBlankRow(complete)) rows.push(complete);
  };
  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    if (character === '"') {
      if (quoted && content[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (character === delimiter && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && content[index + 1] === "\n") index += 1;
      row.push(cell);
      keep(row);
      row = [];
      cell = "";
    } else cell += character;
  }
  row.push(cell);
  keep(row);
  while (rows.length && isBlankRow(rows[rows.length - 1] ?? [])) rows.pop();
  return [{ data: rows, sheet: "CSV" }];
}
