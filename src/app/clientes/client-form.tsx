"use client";

import type { Route } from "next";
import Link from "next/link";
import { useActionState, useState } from "react";

import { FormActions, FormSection, TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { DateField } from "@/components/ui/form-controls";
import { FormMore } from "@/components/ui/form-panel";
import { Icon } from "@/components/ui/icon";
import { MoneyField } from "@/components/ui/money-field";
import { SelectField } from "@/components/ui/select-field";
import { parseNewClientEntities } from "@/features/clients/entity-schemas";
import {
  brazilianStates,
  formatTaxId,
  isValidTaxId,
  normalizePostalCode,
  normalizeTaxId,
  type ClientAddress,
} from "@/features/clients/fiscal";
import { validateClientLinks, type ClientLink } from "@/features/clients/schemas";
import { clientStatusOptions } from "@/features/clients/status";
import { formatCurrency, formatDatePtBr } from "@/features/mvp/format";
import { initialActionState, submittedValues, type ActionState } from "@/lib/forms/action-state";

import { SubmitButton } from "../_components/submit-button";
import { ClientEntitiesField } from "./client-entities-field";
import { DuplicateWarning } from "./duplicate-warning";
import { ClientLinksField } from "./client-links-field";

type ClientFormProps = {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  cancelHref: Route;
  clientId?: string;
  submitLabel: string;
  values?: {
    address: ClientAddress;
    companyName: string | null;
    details: string | null;
    email: string | null;
    links: ClientLink[];
    name: string;
    notes: string | null;
    phone: string | null;
    responsibleName: string | null;
    status: string;
    taxId: string | null;
    website: string | null;
  };
};

const addressFields = [
  "addressPostalCode",
  "addressLine1",
  "addressLine2",
  "addressDistrict",
  "addressCity",
  "addressRegion",
] as const;

/** Mesmas regras do servidor, com a explicação que o aviso genérico de lá não dá. */
function validateFiscal(formData: FormData) {
  const errors: Record<string, string> = {};
  const text = (field: string) => String(formData.get(field) ?? "").trim();
  const taxId = normalizeTaxId(text("taxId"));
  if (taxId && !isValidTaxId(taxId)) {
    errors.taxId = "CPF ou CNPJ inválido. Confira os dígitos (11 para CPF, 14 para CNPJ).";
  }
  const responsible = text("responsibleName");
  if (responsible && (responsible.length < 2 || responsible.length > 120)) {
    errors.responsibleName = "Use de 2 a 120 caracteres ou deixe em branco.";
  }
  const postalCode = text("addressPostalCode");
  if (postalCode && !normalizePostalCode(postalCode)) {
    errors.addressPostalCode = "Use o CEP com 8 dígitos, como 01310-100.";
  }
  const region = text("addressRegion").toUpperCase();
  if (region && !(brazilianStates as readonly string[]).includes(region)) {
    errors.addressRegion = "Use a sigla do estado, como SP.";
  }
  return errors;
}

/**
 * Regras entre campos, conferidas antes de ir ao servidor: link pela metade, empresa/marca
 * sem nome e histórico anterior com só o valor ou só a data.
 */
function validateClient(formData: FormData) {
  const errors: Record<string, string> = {
    ...validateClientLinks(formData),
    ...validateFiscal(formData),
  };
  const entities = parseNewClientEntities(formData);
  if (!entities.success) Object.assign(errors, entities.fieldErrors);

  const priorRevenue = Number(formData.get("priorRevenue") || 0);
  const priorRevenueDate = String(formData.get("priorRevenueDate") ?? "");
  if (priorRevenue > 0 && !priorRevenueDate) {
    errors.priorRevenueDate = "Informe a data de referência deste valor.";
  }
  if (priorRevenueDate && priorRevenue <= 0) {
    errors.priorRevenue = "Informe o total recebido ou limpe a data.";
  }
  return errors;
}

export function ClientForm({ action, cancelHref, clientId, submitLabel, values }: ClientFormProps) {
  const editing = Boolean(clientId);
  const [state, formAction] = useActionState(action, initialActionState);
  const sent = submittedValues(state);
  const [priorCents, setPriorCents] = useState<number | null>(null);
  const [priorDate, setPriorDate] = useState(sent.text("priorRevenueDate"));
  const priorAmount = priorCents !== null && priorCents > 0 ? priorCents / 100 : 0;
  const priorPreviewReady = priorAmount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(priorDate);
  const address = values?.address ?? {};
  // Endereço já salvo ou recusado no envio abre o bloco: esconder o que existe confunde.
  const addressOpen =
    Object.keys(address).length > 0 || addressFields.some((field) => sent.text(field) !== "");

  return (
    <Form action={formAction} className="grid gap-4" state={state} validate={validateClient}>
      {clientId ? <input name="clientId" type="hidden" value={clientId} /> : null}

      <section className="panel-card">
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-brand-soft text-brand-strong">
            <Icon name="user" />
          </span>
          <div>
            <h2>Identificação</h2>
            <p>Como este cliente aparece nas listas, cobranças e alertas.</p>
          </div>
        </div>
        <div className="form-grid sm:grid-cols-2 lg:grid-cols-12">
          <TextField
            className="lg:col-span-5"
            defaultValue={sent.text("name", values?.name ?? "")}
            label="Nome da empresa ou do cliente"
            maxLength={160}
            minLength={2}
            autoComplete="off"
            name="name"
            placeholder="Ex.: Padaria do João"
            required
          />
          <TextField
            className="lg:col-span-4"
            defaultValue={sent.text("companyName", values?.companyName ?? "")}
            label="Razão social ou nome fantasia"
            maxLength={160}
            autoComplete="off"
            name="companyName"
            optional
            placeholder="Ex.: João Alimentos LTDA"
          />
          <SelectField
            className="sm:col-span-2 lg:col-span-3"
            defaultValue={sent.text("status", values?.status ?? "active")}
            hint="Define se o cliente recebe novos serviços e aparece na operação do dia a dia."
            label="Situação comercial"
            name="status"
            options={clientStatusOptions}
          />
        </div>
      </section>

      <section className="panel-card">
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-violet-soft text-violet">
            <Icon name="mail" />
          </span>
          <div>
            <h2>Contato e links</h2>
            <p>Preencha só o que tiver. O que ficar em branco não aparece na ficha.</p>
          </div>
        </div>
        <div className="form-grid sm:grid-cols-2 lg:grid-cols-3">
          <TextField
            defaultValue={sent.text("email", values?.email ?? "")}
            label="E-mail"
            maxLength={254}
            autoComplete="off"
            name="email"
            optional
            placeholder="contato@padariadojoao.com.br"
            type="email"
          />
          <TextField
            defaultValue={sent.text("phone", values?.phone ?? "")}
            label="Telefone"
            maxLength={32}
            autoComplete="off"
            name="phone"
            optional
            placeholder="(11) 98888-7777"
            type="tel"
          />
          <TextField
            className="sm:col-span-2 lg:col-span-1"
            defaultValue={sent.text("website", values?.website ?? "")}
            label="Site"
            maxLength={253}
            autoComplete="off"
            name="website"
            optional
            placeholder="padariadojoao.com.br"
          />
        </div>
        <FormSection
          className="mt-5"
          description="Painel do registrador, pasta de materiais, rede social. Viram atalhos no card do cliente."
          title="Outros links"
        >
          <ClientLinksField links={values?.links} />
        </FormSection>
      </section>

      <section className="panel-card">
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-positive-soft text-positive">
            <Icon name="receipt" />
          </span>
          <div>
            <h2>Dados fiscais</h2>
            <p>Para emitir nota e montar contrato. Tudo opcional.</p>
          </div>
        </div>
        <div className="form-grid sm:grid-cols-2">
          <TextField
            autoComplete="off"
            defaultValue={sent.text("taxId", values?.taxId ? formatTaxId(values.taxId) : "")}
            hint="Pode digitar com ou sem pontuação. Os dígitos verificadores são conferidos ao salvar."
            inputMode="numeric"
            label="CPF ou CNPJ"
            maxLength={18}
            name="taxId"
            optional
            placeholder="00.000.000/0000-00"
          />
          <TextField
            autoComplete="off"
            defaultValue={sent.text("responsibleName", values?.responsibleName ?? "")}
            hint="Quem assina ou responde pelo contrato do lado do cliente."
            label="Responsável"
            maxLength={120}
            name="responsibleName"
            optional
            placeholder="Ex.: Maria Souza"
          />
        </div>
        <FormMore
          className="mt-4"
          defaultOpen={addressOpen}
          description="Endereço de faturamento, como vai na nota fiscal."
          icon="building"
          title="Endereço"
        >
          <div className="form-grid sm:grid-cols-2 lg:grid-cols-6">
            <TextField
              autoComplete="off"
              className="lg:col-span-2"
              defaultValue={sent.text("addressPostalCode", address.postal_code ?? "")}
              inputMode="numeric"
              label="CEP"
              maxLength={9}
              name="addressPostalCode"
              optional
              placeholder="01310-100"
            />
            <TextField
              autoComplete="off"
              className="lg:col-span-4"
              defaultValue={sent.text("addressLine1", address.line1 ?? "")}
              label="Logradouro e número"
              maxLength={160}
              name="addressLine1"
              optional
              placeholder="Av. Paulista, 1000"
            />
            <TextField
              autoComplete="off"
              className="lg:col-span-2"
              defaultValue={sent.text("addressLine2", address.line2 ?? "")}
              label="Complemento"
              maxLength={160}
              name="addressLine2"
              optional
              placeholder="Sala 12"
            />
            <TextField
              autoComplete="off"
              className="lg:col-span-4"
              defaultValue={sent.text("addressDistrict", address.district ?? "")}
              label="Bairro"
              maxLength={160}
              name="addressDistrict"
              optional
            />
            <TextField
              autoComplete="off"
              className="lg:col-span-4"
              defaultValue={sent.text("addressCity", address.city ?? "")}
              label="Cidade"
              maxLength={160}
              name="addressCity"
              optional
            />
            <TextField
              autoComplete="off"
              className="lg:col-span-2"
              defaultValue={sent.text("addressRegion", address.region ?? "")}
              label="UF"
              maxLength={2}
              name="addressRegion"
              optional
              placeholder="SP"
            />
          </div>
        </FormMore>
      </section>

      {editing ? null : (
        <section className="panel-card">
          <div className="section-heading mb-5">
            <span className="section-heading__icon bg-violet-soft text-violet">
              <Icon name="building" />
            </span>
            <div>
              <h2>Empresas e marcas</h2>
              <p>
                Opcional. Use quando este cliente tem mais de um negócio: cada serviço, cobrança ou
                domínio pode ser vinculado a uma delas.
              </p>
            </div>
          </div>
          <ClientEntitiesField />
        </section>
      )}

      <section className="panel-card">
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-warning-soft text-warning">
            <Icon name="file" />
          </span>
          <div>
            <h2>Descrição e observações</h2>
            <p>O que você precisa lembrar deste cliente, separado do que pede atenção.</p>
          </div>
        </div>
        <div className="grid gap-4">
          <TextField
            defaultValue={sent.text("details", values?.details ?? "")}
            hint="Acordos, combinados, histórico e contexto do relacionamento. Fica na ficha do cliente e não marca o card com alerta."
            label="Descrição e acordos"
            maxLength={10000}
            multiline
            autoComplete="off"
            name="details"
            optional
            placeholder="Ex.: reajuste anual em março, aprova peças com a Ana, prefere Pix…"
          />
          <TextField
            defaultValue={sent.text("notes", values?.notes ?? "")}
            hint="Use só para o que exige ficar de olho, como atraso recorrente ou pendência. Marca o card do cliente com um aviso e aparece em destaque na ficha."
            label="Observações de atenção"
            maxLength={5000}
            multiline
            autoComplete="off"
            name="notes"
            optional
            placeholder="Ex.: atrasa com frequência, aguardando contrato assinado…"
          />
          <DateField
            defaultValue={sent.text("notesReminderOn")}
            hint="Cria um lembrete em Alertas nesta data, ligado a este cliente. O campo volta vazio depois de salvar; os lembretes criados ficam na ficha."
            label="Lembrar desta observação em"
            name="notesReminderOn"
            optional
          />
          <FormMore
            description="Use somente se este cliente já pagava você antes de começar a usar o sistema."
            icon="history"
            title="Receita anterior ao Fate Light"
          >
            <div className="form-grid sm:grid-cols-2">
              <MoneyField
                defaultValue={sent.text("priorRevenue")}
                hint="Vira uma única cobrança histórica já quitada, para o total recebido do cliente ficar correto. Não cria serviço nem recorrência."
                label="Total já recebido"
                name="priorRevenue"
                onCentsChange={setPriorCents}
                optional
              />
              <DateField
                defaultValue={sent.text("priorRevenueDate")}
                label="Data de referência"
                name="priorRevenueDate"
                onValueChange={setPriorDate}
                optional
              />
              <TextField
                className="sm:col-span-2"
                defaultValue={sent.text("priorRevenueLabel")}
                hint="Identifica o lançamento na lista de cobranças. Sem texto, fica “Histórico anterior ao sistema”."
                label="Descrição do histórico"
                maxLength={200}
                name="priorRevenueLabel"
                optional
                placeholder="Ex.: Gestão de tráfego 2023–2025"
              />
            </div>
            {priorPreviewReady ? (
              <p className="helper-note" role="status">
                <Icon className="size-4" name="receipt" />
                <span>
                  Será criada uma cobrança histórica quitada de{" "}
                  <strong>{formatCurrency(priorAmount)}</strong> em{" "}
                  <strong>{formatDatePtBr(priorDate)}</strong>.
                </span>
              </p>
            ) : null}
          </FormMore>
        </div>
      </section>

      {clientId ? null : <DuplicateWarning duplicates={state.duplicates} subject="cliente" />}

      <FormActions className="form-actions--page">
        <Link className="button button--secondary" href={cancelHref}>
          Cancelar
        </Link>
        <SubmitButton idleLabel={submitLabel} />
      </FormActions>
    </Form>
  );
}
