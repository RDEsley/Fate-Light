/**
 * Leitura dos dados públicos de registro de um domínio pelo RDAP, o sucessor do WHOIS em JSON.
 * Só o que o formulário usa: a data de expiração e o nome do registrador.
 */

export type RdapRegistration = {
  expiresOn: string | null;
  registrar: string | null;
};

type RdapEvent = { eventAction?: unknown; eventDate?: unknown };
type RdapEntity = { roles?: unknown; vcardArray?: unknown };

const isoDate = /^\d{4}-\d{2}-\d{2}/;

/** Nome formatado (`fn`) de um vCard em jCard: `["vcard", [["fn", {}, "text", "Nome"], ...]]`. */
function vcardName(vcardArray: unknown) {
  if (!Array.isArray(vcardArray) || !Array.isArray(vcardArray[1])) return null;
  for (const property of vcardArray[1] as unknown[]) {
    if (Array.isArray(property) && property[0] === "fn" && typeof property[3] === "string") {
      const name = property[3].trim();
      return name ? name.slice(0, 120) : null;
    }
  }
  return null;
}

export function parseRdapRegistration(payload: unknown): RdapRegistration {
  if (!payload || typeof payload !== "object") return { expiresOn: null, registrar: null };
  const record = payload as { entities?: unknown; events?: unknown };

  const events = Array.isArray(record.events) ? (record.events as RdapEvent[]) : [];
  const expiration = events.find(
    (event) => event?.eventAction === "expiration" && typeof event.eventDate === "string",
  );
  const eventDate = expiration ? String(expiration.eventDate) : "";
  // A data vem como instante UTC ("2027-05-10T03:00:00Z"); o registro vale pelo dia civil.
  const expiresOn = isoDate.test(eventDate) ? eventDate.slice(0, 10) : null;

  const entities = Array.isArray(record.entities) ? (record.entities as RdapEntity[]) : [];
  const registrarEntity = entities.find(
    (entity) => Array.isArray(entity?.roles) && (entity.roles as unknown[]).includes("registrar"),
  );
  const registrar = registrarEntity ? vcardName(registrarEntity.vcardArray) : null;

  return { expiresOn, registrar };
}
