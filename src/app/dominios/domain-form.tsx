"use client";

import { useActionState, useState, useTransition } from "react";

import { lookupDomainRegistration } from "@/app/_actions/domain-lookup";
import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions, TextField, ToggleCard } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import {
  ClientCombobox,
  DateField,
  EntitySelect,
  type ClientEntityOption,
  type ClientOption,
} from "@/components/ui/form-controls";
import { FormMore } from "@/components/ui/form-panel";
import { Icon } from "@/components/ui/icon";
import { MoneyField } from "@/components/ui/money-field";
import { pushToast } from "@/components/ui/toast-store";
import { formatDatePtBr } from "@/features/mvp/format";
import { initialActionState, submittedValues, type ActionState } from "@/lib/forms/action-state";

export type DomainValues = {
  autoRenew: boolean;
  clientEntityId: string | null;
  /** Nulo quando o domínio é da própria empresa. */
  clientId: string | null;
  cost: number | null;
  domain: string;
  expiresOn: string;
  id: string;
  notes: string | null;
  paymentResponsibility: string;
  registrar: string | null;
};

/**
 * Formulário de domínio usado tanto na criação quanto na edição. Ao escolher o cliente,
 * o que já está cadastrado nele (site e responsável) é sugerido: redigitar dado que o
 * sistema já tem é a parte mais chata de acompanhar domínio. "Buscar no registro" lê a data
 * de expiração e o registrador no RDAP público, para não depender de abrir o painel do
 * registrador só para copiar uma data.
 */
export function DomainForm({
  action,
  clients,
  domain,
  entities = [],
  onCancel,
  returnTo,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  clients: (ClientOption & { website?: string | null })[];
  domain?: DomainValues;
  entities?: ClientEntityOption[];
  onCancel?: () => void;
  /** Lista de onde a pessoa veio, com busca e filtros. */
  returnTo?: string;
}) {
  const editing = Boolean(domain);
  const [state, formAction] = useActionState(action, initialActionState);
  const sent = submittedValues(state);
  const [clientId, setClientId] = useState(domain?.clientId ?? "");
  const [domainName, setDomainName] = useState(domain?.domain ?? "");
  const [responsibility, setResponsibility] = useState(domain?.paymentResponsibility ?? "");
  const [suggestion, setSuggestion] = useState<string | null>(null);
  // Os campos de data e registrador não são controlados: a busca os remonta com o valor novo.
  const [lookup, setLookup] = useState<{
    expiresOn: string | null;
    registrar: string | null;
    round: number;
  }>({ expiresOn: null, registrar: null, round: 0 });
  const [searching, startSearch] = useTransition();

  const searchRegistry = () => {
    if (!domainName.trim()) {
      pushToast({ message: "Digite o domínio antes de buscar no registro.", tone: "warning" });
      return;
    }
    startSearch(async () => {
      const result = await lookupDomainRegistration(domainName);
      if (result.status === "failed") {
        pushToast({ message: result.message, tone: "warning" });
        return;
      }
      setLookup((current) => ({
        expiresOn: result.expiresOn ?? current.expiresOn,
        registrar: result.registrar ?? current.registrar,
        round: current.round + 1,
      }));
      const found = [
        result.expiresOn ? `expira em ${formatDatePtBr(result.expiresOn)}` : null,
        result.registrar ? `registrador ${result.registrar}` : null,
      ]
        .filter(Boolean)
        .join(", ");
      pushToast({ message: `Dados do registro preenchidos: ${found}. Confira antes de salvar.` });
    });
  };
  // Empresa já arquivada não está na lista: oferecer o seletor apagaria o vínculo ao salvar. Sem o
  // campo, o servidor mantém a empresa atual.
  const keepsArchivedEntity =
    Boolean(domain?.clientEntityId) &&
    clientId === domain?.clientId &&
    !entities.some((entity) => entity.id === domain?.clientEntityId);
  const hasEntities =
    !keepsArchivedEntity &&
    Boolean(clientId) &&
    entities.some((entity) => entity.clientId === clientId);

  const applyClient = (client: ClientOption | null) => {
    setClientId(client?.id ?? "");
    if (!client) {
      setSuggestion(null);
      return;
    }
    const picked = clients.find((entry) => entry.id === client.id);
    if (!responsibility) setResponsibility(client.name);
    // Só sugere: sobrescrever o que a pessoa digitou seria pior do que não ajudar.
    setSuggestion(picked?.website && !domainName ? picked.website : null);
  };

  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      {domain ? <input name="id" type="hidden" value={domain.id} /> : null}
      {returnTo ? <input name="returnTo" type="hidden" value={returnTo} /> : null}

      <div className="form-grid sm:grid-cols-2 lg:grid-cols-12">
        <ClientCombobox
          className="lg:col-span-6"
          clients={clients}
          defaultFilter="all"
          defaultValue={domain?.clientId ?? ""}
          hint="Deixe em branco quando o domínio é da própria empresa, como o seu site."
          onSelect={applyClient}
          optional
        />
        <TextField
          className="lg:col-span-6"
          help={
            suggestion ? (
              <button
                className="text-left underline underline-offset-2"
                onClick={() => {
                  setDomainName(suggestion);
                  setSuggestion(null);
                }}
                type="button"
              >
                Usar o site cadastrado no cliente: {suggestion}
              </button>
            ) : (
              <button
                className="inline-flex min-h-9 items-center gap-1 text-left font-semibold underline underline-offset-2 disabled:opacity-60"
                disabled={searching}
                onClick={searchRegistry}
                type="button"
              >
                <Icon className="size-3.5" name="search" />
                {searching ? "Buscando no registro…" : "Buscar data e registrador no registro"}
              </button>
            )
          }
          label="Domínio"
          maxLength={253}
          name="domain"
          onValueChange={setDomainName}
          placeholder="exemplo.com.br"
          required
          value={domainName}
        />
        <DateField
          className="lg:col-span-4"
          defaultValue={lookup.expiresOn ?? domain?.expiresOn}
          key={`expires-${lookup.round}`}
          label="Data de expiração"
          name="expiresOn"
          required
        />
        <TextField
          className={hasEntities ? "lg:col-span-4" : "lg:col-span-8"}
          hint="Quem paga a renovação: você, o cliente ou um terceiro. Aparece no card para você saber a quem cobrar quando o prazo chegar."
          label="Responsável pelo pagamento"
          maxLength={120}
          minLength={2}
          name="paymentResponsibility"
          onValueChange={setResponsibility}
          placeholder="Ex.: Empresa"
          required
          value={responsibility}
        />
        {keepsArchivedEntity ? null : (
          <EntitySelect
            className="sm:col-span-2 lg:col-span-4"
            clientId={clientId || null}
            defaultValue={sent.text("clientEntityId", domain?.clientEntityId ?? "")}
            entities={entities}
          />
        )}
      </div>

      <FormMore
        defaultOpen={editing}
        description="Registrador, custo, renovação e observações"
        title="Mais detalhes"
      >
        <div className="form-grid sm:grid-cols-2">
          <TextField
            defaultValue={lookup.registrar ?? sent.text("registrar", domain?.registrar ?? "")}
            key={`registrar-${lookup.round}`}
            hint="Cole o link do painel para abrir a renovação com um clique."
            label="Registrador"
            maxLength={120}
            name="registrar"
            optional
            placeholder="Ex.: godaddy.com ou GoDaddy"
          />
          <MoneyField
            defaultValue={sent.text(
              "cost",
              domain?.cost === null || domain?.cost === undefined ? "" : String(domain.cost),
            )}
            label="Custo"
            name="cost"
            optional
          />
        </div>
        <ToggleCard
          defaultChecked={sent.checkbox("autoRenew", domain?.autoRenew)}
          description="O registrador cobra e renova sozinho quando o prazo vence."
          name="autoRenew"
          title="Renovação automática"
        />
        <TextField
          defaultValue={sent.text("notes", domain?.notes ?? "")}
          label="Observações"
          maxLength={5000}
          multiline
          name="notes"
          optional
          placeholder="Login usado, combinados sobre a renovação…"
        />
      </FormMore>

      <FormActions>
        {onCancel ? (
          <button className="button button--secondary" onClick={onCancel} type="button">
            Cancelar
          </button>
        ) : null}
        <SubmitButton idleLabel={editing ? "Salvar domínio" : "Criar domínio"} />
      </FormActions>
    </Form>
  );
}
