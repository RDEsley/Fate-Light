"use server";

import { domainNameSchema } from "@/features/mvp/schemas";
import { parseRdapRegistration } from "@/features/domains/rdap";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

export type DomainLookupResult =
  | { expiresOn: string | null; registrar: string | null; status: "found" }
  | { message: string; status: "failed" };

const notFound: DomainLookupResult = {
  message: "Não encontramos os dados de registro deste domínio. Preencha a data à mão.",
  status: "failed",
};

/**
 * Busca a data de expiração e o registrador no RDAP público. O endereço é fixo (rdap.org, que
 * encaminha ao servidor oficial de cada extensão) e o nome passa pela mesma validação do
 * cadastro, então não há como apontar a busca para outro lugar. Só preenche o formulário: nada é
 * gravado sem a pessoa salvar.
 */
export async function lookupDomainRegistration(rawDomain: string): Promise<DomainLookupResult> {
  await requireWorkspaceContext();
  const domain = domainNameSchema.safeParse(rawDomain);
  if (!domain.success || !domain.data.includes(".")) {
    return { message: "Digite um domínio válido, como exemplo.com.br.", status: "failed" };
  }

  try {
    const response = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain.data)}`, {
      cache: "no-store",
      headers: { Accept: "application/rdap+json, application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return notFound;
    const registration = parseRdapRegistration(await response.json());
    if (!registration.expiresOn && !registration.registrar) return notFound;
    return { ...registration, status: "found" };
  } catch {
    return {
      message: "A consulta ao registro não respondeu agora. Tente de novo ou preencha à mão.",
      status: "failed",
    };
  }
}
