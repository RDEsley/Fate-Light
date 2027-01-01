import { brazilianStates, normalizePostalCode } from "@/features/clients/fiscal";

/** Regras do endereço da empresa, iguais no formulário e na Server Action. */

export const stateOptions = [
  { label: "Não informar", value: "" },
  ...brazilianStates.map((value) => ({ label: value, value })),
];

function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toUpperCase();
}

/**
 * Sigla da UF. O campo já foi texto livre: "pe" ainda vale, e o que não é sigla devolve `null`
 * para a tela pedir a correção em vez de escolher por conta própria.
 */
export function toStateCode(value: string | null | undefined) {
  const wanted = fold(value ?? "");
  if (!wanted) return "";
  return brazilianStates.find((code) => code === wanted) ?? null;
}

const examples = new Set([
  "BAIRRO",
  "CIDADE",
  "COMPLEMENTO",
  "ENDERECO",
  "ESTADO",
  "EXEMPLO",
  "LOGRADOURO",
  "LOGRADOURO E NUMERO",
  "NOME DA EMPRESA",
  "NOME FANTASIA",
  "RAZAO SOCIAL",
  "RUA",
  "TESTE",
  "UF",
]);

/** O rótulo do campo ou um texto de modelo no lugar do dado: "ESTADO", "Cidade", "Rua". */
export function isExampleText(value: string | null | undefined) {
  return examples.has(fold(value ?? "").replace(/[.,:;]+$/, ""));
}

const textFields = [
  "workspaceName",
  "legalName",
  "tradeName",
  "addressLine1",
  "addressLine2",
  "addressDistrict",
  "addressCity",
] as const;

/** Erros por campo do cadastro da empresa; vazio quando tudo pode ser salvo. */
export function workspaceFieldErrors(read: (field: string) => string) {
  const errors: Record<string, string> = {};
  for (const field of textFields) {
    if (isExampleText(read(field))) {
      errors[field] = "Isto parece um texto de exemplo. Informe o dado real.";
    }
  }
  if (toStateCode(read("addressRegion")) === null) {
    errors.addressRegion = "Escolha o estado na lista.";
  }
  const postalCode = read("postalCode").trim();
  if (postalCode && normalizePostalCode(postalCode) === null) {
    errors.postalCode = "CEP inválido. Informe os 8 dígitos.";
  }
  return errors;
}
