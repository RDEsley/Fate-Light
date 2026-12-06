"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormActions, TextField } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { SelectField } from "@/components/ui/select-field";
import { contactLabelOptions, phoneHref, whatsappHref } from "@/features/clients/contacts";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { archiveClientContact, createClientContact, updateClientContact } from "./contact-actions";

export type ClientContact = {
  email: string | null;
  id: string;
  label: string | null;
  name: string;
  phone: string | null;
};

function ContactForm({
  clientId,
  contact,
  onCancel,
}: {
  clientId: string;
  contact?: ClientContact;
  onCancel: () => void;
}) {
  const [state, formAction] = useActionState(
    contact ? updateClientContact : createClientContact,
    initialActionState,
  );
  const sent = submittedValues(state);
  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <input name="clientId" type="hidden" value={clientId} />
      {contact ? <input name="contactId" type="hidden" value={contact.id} /> : null}
      <div className="form-grid sm:grid-cols-2">
        <TextField
          defaultValue={sent.text("name", contact?.name ?? "")}
          label="Nome do contato"
          maxLength={120}
          minLength={2}
          name="name"
          placeholder="Ex.: Ana do financeiro"
          required
        />
        <SelectField
          defaultValue={sent.text("label", contact?.label ?? "WhatsApp")}
          hint="Diz para que serve este contato: falar pelo WhatsApp, ligar no fixo, mandar boleto ao financeiro."
          label="Rótulo"
          name="label"
          options={[...contactLabelOptions]}
        />
        <TextField
          defaultValue={sent.text("phone", contact?.phone ?? "")}
          hint="Informe o telefone, o e-mail ou os dois."
          label="Telefone"
          maxLength={32}
          name="phone"
          optional
          type="tel"
        />
        <TextField
          defaultValue={sent.text("email", contact?.email ?? "")}
          label="E-mail"
          maxLength={254}
          name="email"
          optional
          type="email"
        />
      </div>
      <FormActions>
        <button className="button button--secondary" onClick={onCancel} type="button">
          Cancelar
        </button>
        <SubmitButton idleLabel={contact ? "Salvar contato" : "Adicionar contato"} />
      </FormActions>
    </Form>
  );
}

function ContactCard({
  clientId,
  contact,
  readOnly,
}: {
  clientId: string;
  contact: ClientContact;
  readOnly: boolean;
}) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <article className="entity-card entity-card--editing">
        <h3 className="font-black">Editar {contact.name}</h3>
        <ContactForm clientId={clientId} contact={contact} onCancel={() => setEditing(false)} />
      </article>
    );
  }
  const isWhatsApp = contact.label === "WhatsApp";
  return (
    <article className="entity-card">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 font-black break-words">{contact.name}</h3>
        {contact.label ? <span className="entity-chip">{contact.label}</span> : null}
      </div>
      {contact.phone ? (
        <a
          className="client-detail-link text-sm"
          href={isWhatsApp ? whatsappHref(contact.phone) : phoneHref(contact.phone)}
          rel={isWhatsApp ? "noreferrer noopener" : undefined}
          target={isWhatsApp ? "_blank" : undefined}
        >
          <Icon className="size-3.5" name="phone" /> {contact.phone}
          {isWhatsApp ? <span className="sr-only"> (abre o WhatsApp)</span> : null}
        </a>
      ) : null}
      {contact.email ? (
        // Uma linha só, cortada no fim: quebrar o e-mail no meio dificultava a leitura.
        <a
          className="client-detail-link flex min-w-0 items-center gap-1 text-sm"
          href={`mailto:${contact.email}`}
          title={contact.email}
        >
          <Icon className="size-3.5 shrink-0" name="mail" />
          <span className="truncate">{contact.email}</span>
        </a>
      ) : null}
      {readOnly ? null : (
        <div className="entity-card__actions">
          <button
            aria-label={`Editar ${contact.name}`}
            className="entity-card__action"
            onClick={() => setEditing(true)}
            type="button"
          >
            Editar
          </button>
          <form action={archiveClientContact}>
            <input name="clientId" type="hidden" value={clientId} />
            <input name="contactId" type="hidden" value={contact.id} />
            <ConfirmDialog
              className="entity-card__action"
              confirmLabel="Remover contato"
              confirmation="Ele sai da ficha deste cliente. O registro de alterações continua no histórico."
              icon="archive"
              label="Remover"
              title={`Remover ${contact.name}`}
              tone="default"
            />
          </form>
        </div>
      )}
    </article>
  );
}

/**
 * Contatos além do e-mail e telefone principais do cadastro: quem atende no WhatsApp, o
 * fixo da recepção, o financeiro que recebe o boleto. Cada um com um rótulo que diz para
 * que serve.
 */
export function ClientContactsSection({
  clientId,
  contacts,
  readOnly,
}: {
  clientId: string;
  contacts: ClientContact[];
  readOnly: boolean;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <section className="panel-card mt-4" id="contatos">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="section-heading">
          <span className="section-heading__icon bg-brand-soft text-brand-strong">
            <Icon name="users" />
          </span>
          <div>
            <h2>Contatos</h2>
            <p>Outras pessoas e canais deste cliente, cada um com o seu rótulo.</p>
          </div>
        </div>
        {readOnly || adding ? null : (
          <button
            className="button button--secondary button--small"
            onClick={() => setAdding(true)}
            type="button"
          >
            <Icon className="size-4" name="plus" /> Adicionar contato
          </button>
        )}
      </div>
      {adding ? (
        <div className="entity-card entity-card--editing mt-4">
          <h3 className="font-black">Novo contato</h3>
          <ContactForm clientId={clientId} onCancel={() => setAdding(false)} />
        </div>
      ) : null}
      {contacts.length ? (
        <div className="entity-grid mt-4">
          {contacts.map((contact) => (
            <ContactCard
              clientId={clientId}
              contact={contact}
              key={contact.id}
              readOnly={readOnly}
            />
          ))}
        </div>
      ) : adding ? null : (
        <p className="text-muted mt-3 text-sm">
          Nenhum contato adicional. O e-mail e o telefone principais ficam em Dados do cliente.
        </p>
      )}
    </section>
  );
}
