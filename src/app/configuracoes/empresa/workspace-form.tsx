"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { FormActions, TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { SelectField } from "@/components/ui/select-field";
import { UnsavedChangesBar } from "@/components/ui/unsaved-changes";
import { formatTaxId, isValidTaxId, normalizeTaxId } from "@/features/clients/fiscal";
import { stateOptions, toStateCode, workspaceFieldErrors } from "@/features/workspace/address";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { updateWorkspaceConfiguration } from "./actions";

type WorkspaceFormProps = {
  /** Modo visitante: nada é salvo, então não há o que avisar ao sair. */
  readOnly?: boolean;
  settings: {
    address_city: string | null;
    address_district: string | null;
    address_line1: string | null;
    address_line2: string | null;
    address_region: string | null;
    country_code: string;
    date_format: string;
    default_alert_offsets: number[];
    legal_name: string;
    postal_code: string | null;
    tax_id: string | null;
    trade_name: string | null;
  };
  workspace: {
    currency: string;
    name: string;
    timezone: string;
  };
};

const timezoneOptions = [
  { label: "São Paulo", value: "America/Sao_Paulo" },
  { label: "Recife", value: "America/Recife" },
  { label: "Manaus", value: "America/Manaus" },
  { label: "Rio Branco", value: "America/Rio_Branco" },
  { label: "UTC", value: "UTC" },
];

function validateWorkspace(formData: FormData): Record<string, string> {
  const errors = workspaceFieldErrors((field) => String(formData.get(field) ?? ""));
  const taxId = normalizeTaxId(String(formData.get("taxId") ?? ""));
  if (!taxId || isValidTaxId(taxId)) return errors;
  return {
    ...errors,
    taxId: "CPF ou CNPJ inválido. Confira os dígitos (11 para CPF, 14 para CNPJ).",
  };
}

/** "Descartar" remonta o formulário: todo campo volta ao que está salvo. */
export function WorkspaceForm(props: WorkspaceFormProps) {
  const [version, setVersion] = useState(0);
  return (
    <SettingsForm key={version} onDiscard={() => setVersion((value) => value + 1)} {...props} />
  );
}

function SettingsForm({
  onDiscard,
  readOnly = false,
  settings,
  workspace,
}: WorkspaceFormProps & { onDiscard: () => void }) {
  const [state, formAction] = useActionState(updateWorkspaceConfiguration, initialActionState);
  // O React devolve todo campo ao `defaultValue` quando a action termina. Sem reler o que
  // foi enviado, um CNPJ com dígito a menos apagava as outras doze edições da tela.
  const sent = submittedValues(state);
  // O estado já foi texto livre. O que não é uma UF não some calado: o campo chega marcado.
  const savedRegion = toStateCode(settings.address_region);

  return (
    <Form action={formAction} className="grid gap-4" state={state} validate={validateWorkspace}>
      {/* Valores fixos: a action ainda os exige, mas não há o que escolher. */}
      <input name="countryCode" type="hidden" value={settings.country_code} />
      <input name="dateFormat" type="hidden" value="DD/MM/YYYY" />
      <section className="panel-card">
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-brand-soft text-brand-strong">
            <Icon name="building" />
          </span>
          <div>
            <h2>Identidade</h2>
            <p>Como a empresa aparece no sistema e nos documentos.</p>
          </div>
        </div>
        <div className="form-grid sm:grid-cols-2">
          <TextField
            defaultValue={sent.text("workspaceName", workspace.name)}
            hint="Aparece no topo das páginas e nos relatórios."
            label="Nome da empresa"
            maxLength={120}
            minLength={2}
            name="workspaceName"
            required
          />
          <TextField
            defaultValue={sent.text("legalName", settings.legal_name)}
            label="Razão social"
            maxLength={160}
            name="legalName"
            required
          />
          <TextField
            defaultValue={sent.text("tradeName", settings.trade_name ?? "")}
            label="Nome fantasia"
            maxLength={160}
            name="tradeName"
            optional
          />
          <TextField
            defaultValue={sent.text("taxId", settings.tax_id ? formatTaxId(settings.tax_id) : "")}
            inputMode="numeric"
            label="CPF ou CNPJ"
            maxLength={24}
            name="taxId"
            optional
            placeholder="00.000.000/0000-00"
          />
        </div>
      </section>

      <section className="panel-card">
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-violet-soft text-violet">
            <Icon name="globe" />
          </span>
          <div>
            <h2>Endereço</h2>
            <p>Tudo opcional. Preencha só o que usar.</p>
          </div>
        </div>
        <div className="form-grid sm:grid-cols-6">
          <TextField
            autoComplete="street-address"
            className="sm:col-span-4"
            defaultValue={sent.text("addressLine1", settings.address_line1 ?? "")}
            label="Logradouro e número"
            maxLength={160}
            name="addressLine1"
          />
          <TextField
            className="sm:col-span-2"
            defaultValue={sent.text("addressLine2", settings.address_line2 ?? "")}
            label="Complemento"
            maxLength={160}
            name="addressLine2"
          />
          <TextField
            className="sm:col-span-3"
            defaultValue={sent.text("addressDistrict", settings.address_district ?? "")}
            label="Bairro"
            maxLength={100}
            name="addressDistrict"
          />
          <TextField
            autoComplete="address-level2"
            className="sm:col-span-3"
            defaultValue={sent.text("addressCity", settings.address_city ?? "")}
            label="Cidade"
            maxLength={100}
            name="addressCity"
          />
          <SelectField
            className="sm:col-span-3"
            defaultValue={sent.text("addressRegion", savedRegion ?? "")}
            error={
              savedRegion === null
                ? `“${settings.address_region}” não é um estado. Escolha na lista.`
                : undefined
            }
            label="Estado"
            name="addressRegion"
            options={stateOptions}
          />
          <TextField
            autoComplete="postal-code"
            className="sm:col-span-3"
            defaultValue={sent.text("postalCode", settings.postal_code ?? "")}
            inputMode="numeric"
            label="CEP"
            maxLength={20}
            name="postalCode"
            placeholder="00000-000"
          />
        </div>
      </section>

      <section className="panel-card">
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-warning-soft text-warning">
            <Icon name="wallet" />
          </span>
          <div>
            <h2>Preferências financeiras</h2>
            <p>Regras que valem para toda a empresa.</p>
          </div>
        </div>
        <div className="form-grid sm:grid-cols-2">
          <SelectField
            defaultValue={sent.text("timezone", workspace.timezone)}
            hint="Muda a interpretação de “hoje” e afeta as agendas futuras."
            label="Fuso horário da empresa"
            name="timezone"
            options={timezoneOptions}
          />
        </div>
        <p className="helper-note mt-4">
          <Icon className="size-4 shrink-0" name="info" /> Valores em{" "}
          {workspace.currency === "BRL" ? "reais (BRL)" : workspace.currency} e datas em DD/MM/AAAA,
          fixos para manter o histórico consistente.
        </p>
      </section>

      {readOnly ? null : <UnsavedChangesBar onDiscard={onDiscard} state={state} />}
      <FormActions className="form-actions--page">
        <SubmitButton idleLabel="Salvar configurações" />
      </FormActions>
    </Form>
  );
}
