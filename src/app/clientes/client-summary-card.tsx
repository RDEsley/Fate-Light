"use client";

import type { Route } from "next";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";

import { restoreClient } from "@/app/clientes/actions";
import { ClientCardStatusMenu } from "@/app/clientes/client-card-status-menu";
import { Money } from "@/components/ui/money";
import { Icon } from "@/components/ui/icon";
import type { Partnership } from "@/features/clients/partnership";
import { readClientLinks, type ClientLink } from "@/features/clients/schemas";
import { clientStatusInfo } from "@/features/clients/status";
import { formatCurrency } from "@/features/mvp/format";

export type ClientSummaryCardProps = {
  activeServices: number;
  clientId: string;
  email: string | null;
  entityCount: number;
  earned: number;
  expiringDomains: number;
  links: unknown;
  name: string;
  notes: string | null;
  /** Valor bruto vencido, o que o cliente deve. */
  overdueAmount: number;
  overdueCharges: number;
  /** Tempo desde o primeiro pagamento; `null` enquanto o cliente não pagou nada. */
  partnership: Partnership | null;
  phone: string | null;
  /** Pessoa de contato: a segunda linha do card, logo abaixo do nome da empresa. */
  responsibleName?: string | null;
  showingArchived: boolean;
  status: string;
  tradeName: string | null;
  website: string | null;
};

/**
 * Card da lista: área vazia abre a ficha; indicadores e contatos são atalhos
 * próprios, com z-index acima do link esticado (sem âncoras aninhadas).
 */
/** Contatos sempre à vista; o resto fica atrás de "Mais", para os cards terem a mesma altura. */
const visibleContacts = 2;

export function ClientSummaryCard({
  activeServices,
  clientId,
  email,
  entityCount,
  earned,
  expiringDomains,
  links,
  name,
  notes,
  overdueAmount,
  overdueCharges,
  partnership,
  phone,
  responsibleName,
  showingArchived,
  status,
  tradeName,
  website,
}: ClientSummaryCardProps) {
  const statusInfo = clientStatusInfo(status);
  const moreId = useId();
  const [showAllContacts, setShowAllContacts] = useState(false);
  const detailHref = `/clientes/${clientId}` as Route;
  const clientLinks = readClientLinks(links) as ClientLink[];
  // Telefone e e-mail primeiro: são o que mais se usa direto do card.
  const contacts: Array<{ key: string; node: ReactNode }> = [
    ...(phone
      ? [
          {
            key: "phone",
            node: (
              <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} title={phone}>
                <Icon className="size-3.5" name="phone" />
                <span className="truncate">{phone}</span>
              </a>
            ),
          },
        ]
      : []),
    ...(email
      ? [
          {
            key: "email",
            node: (
              <a href={`mailto:${email}`} title={email}>
                <Icon className="size-3.5" name="mail" />
                <span className="truncate">{email}</span>
              </a>
            ),
          },
        ]
      : []),
    ...(website
      ? [
          {
            key: "website",
            node: (
              <a
                href={`https://${website}`}
                rel="noreferrer noopener"
                target="_blank"
                title={website}
              >
                <Icon className="size-3.5" name="globe" />
                <span className="truncate">{website}</span>
              </a>
            ),
          },
        ]
      : []),
    ...clientLinks.map((link, index) => ({
      // O índice evita chave repetida quando o mesmo endereço foi cadastrado duas vezes.
      key: `link-${index}-${link.url}`,
      node: (
        <a href={`https://${link.url}`} rel="noreferrer noopener" target="_blank" title={link.url}>
          <Icon className="size-3.5" name="link" />
          <span className="truncate">{link.label}</span>
        </a>
      ),
    })),
  ];
  const hiddenCount = Math.max(0, contacts.length - visibleContacts);
  const shownContacts = showAllContacts ? contacts : contacts.slice(0, visibleContacts);
  const hasContact = contacts.length > 0 || Boolean(notes);

  return (
    <article className="cartoon-card client-summary-card flex min-h-52 flex-col p-4 sm:p-5">
      <Link
        aria-label={`Abrir cliente ${name}`}
        className="client-summary-card__stretch"
        href={detailHref}
        tabIndex={-1}
      />
      <div className="client-summary-card__body">
        <div className="flex items-start justify-between gap-3">
          <span className="bg-brand-soft text-brand-strong border-brand/20 grid size-11 place-items-center rounded-2xl border font-black">
            {name.slice(0, 1).toUpperCase()}
          </span>
          {showingArchived ? (
            <span className={statusInfo.className}>
              <Icon className="size-3.5" name={statusInfo.icon} />
              {statusInfo.label}
            </span>
          ) : (
            <ClientCardStatusMenu clientId={clientId} status={status} />
          )}
        </div>
        <Link
          className="hover:text-brand-strong mt-4 text-lg font-black tracking-[-0.02em]"
          href={detailHref}
        >
          {name}
        </Link>
        {/* Empresa em cima, pessoa de contato embaixo; sem responsável, a razão social.
            Uma linha só: texto longo empurrava o card inteiro para baixo. */}
        {responsibleName ? (
          <p
            className="text-muted mt-1 flex min-w-0 items-center gap-1.5 text-sm"
            title={`Responsável: ${responsibleName}`}
          >
            <Icon className="size-3.5 shrink-0" name="user" />
            <span className="sr-only">Responsável: </span>
            <span className="truncate">{responsibleName}</span>
          </p>
        ) : tradeName ? (
          <p className="text-muted mt-1 truncate text-sm" title={tradeName}>
            {tradeName}
          </p>
        ) : null}
        <div className="client-card-signals" aria-label="Atalhos operacionais">
          <Link
            aria-label={`${countLabel(activeServices, "serviço", "serviços")} ativo(s). Abrir serviços`}
            className="client-card-signal"
            href={`/clientes/${clientId}#servicos`}
            title={`${activeServices} serviço(s) ativo(s)`}
          >
            <Icon name="briefcase" /> {countLabel(activeServices, "serviço", "serviços")}
          </Link>
          {entityCount ? (
            <Link
              aria-label={`${entityCount} empresa(s)/marca(s). Abrir empresas`}
              className="client-card-signal"
              href={`/clientes/${clientId}#empresas`}
              title="Empresas ou marcas cadastradas neste cliente"
            >
              <Icon name="building" /> {entityCount}{" "}
              {entityCount === 1 ? "empresa/marca" : "empresas/marcas"}
            </Link>
          ) : null}
          {overdueCharges ? (
            <Link
              aria-label={`${countLabel(overdueCharges, "vencida", "vencidas")}, ${formatCurrency(overdueAmount)} em atraso. Abrir vencidas`}
              className="client-card-signal is-critical"
              href={`/cobrancas?clientId=${clientId}&state=overdue`}
              title={`${overdueCharges} cobrança(s) vencida(s) em atraso`}
            >
              <Icon name="alert" /> {countLabel(overdueCharges, "vencida", "vencidas")} ·{" "}
              <Money value={overdueAmount} />
            </Link>
          ) : null}
          {expiringDomains ? (
            <Link
              aria-label={`${countLabel(expiringDomains, "domínio a vencer", "domínios a vencer")}. Abrir domínios`}
              className="client-card-signal is-warning"
              href={`/dominios?clientId=${clientId}&state=expiring`}
              title={`${expiringDomains} domínio(s) vencendo em até 30 dias`}
            >
              <Icon name="globe" />{" "}
              {countLabel(expiringDomains, "domínio a vencer", "domínios a vencer")}
            </Link>
          ) : null}
          {partnership ? (
            <Link
              aria-label={`${partnership.text}. Abrir histórico de cobranças`}
              className="client-card-signal"
              href={`/clientes/${clientId}#historico-cobrancas`}
              title={partnership.title}
            >
              <Icon name="history" /> {partnership.text}
            </Link>
          ) : (
            <span title="A parceria começa no primeiro pagamento recebido deste cliente">
              <Icon name="history" /> Aguardando 1º pagamento
            </span>
          )}
          {earned > 0 ? (
            <Link
              aria-label={`Já recebido ${formatCurrency(earned)}. Abrir cobranças pagas`}
              className="client-card-signal is-positive"
              href={`/cobrancas?clientId=${clientId}&state=paid`}
              title="Total já recebido deste cliente"
            >
              <Icon name="wallet" /> <Money value={earned} />
            </Link>
          ) : null}
        </div>
        {hasContact ? (
          <div className="client-card-contact" id={moreId}>
            {shownContacts.map((contact) => (
              <span className="contents" key={contact.key}>
                {contact.node}
              </span>
            ))}
            {hiddenCount ? (
              <button
                aria-controls={moreId}
                aria-expanded={showAllContacts}
                className="client-card-contact__more"
                onClick={() => setShowAllContacts((current) => !current)}
                type="button"
              >
                <Icon
                  className={`size-3.5 transition-transform ${showAllContacts ? "rotate-180" : ""}`}
                  name="chevron-down"
                />
                {showAllContacts ? "Mostrar menos" : `Mais ${hiddenCount} contato(s) e link(s)`}
              </button>
            ) : null}
            {notes ? (
              <Link
                className="client-card-contact__note"
                href={`/clientes/${clientId}#observacoes`}
              >
                <Icon className="size-3.5" name="info" />
                <span className="truncate">Tem observações</span>
              </Link>
            ) : null}
          </div>
        ) : null}
        <div className="border-line mt-auto flex items-center justify-between gap-3 border-t pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              className="text-brand-strong inline-flex items-center gap-1 text-sm font-black"
              href={detailHref}
            >
              Abrir cliente <Icon className="size-3.5" name="chevron-right" />
            </Link>
            {!showingArchived ? (
              <Link
                className="text-muted hover:text-foreground text-xs font-bold"
                href={`/clientes/${clientId}?action=new-service#servicos`}
              >
                Novo serviço
              </Link>
            ) : null}
          </div>
          {showingArchived ? (
            <form action={restoreClient}>
              <input name="clientId" type="hidden" value={clientId} />
              <button className="text-muted hover:text-foreground text-xs font-bold" type="submit">
                Desarquivar
              </button>
            </form>
          ) : null}
        </div>
      </div>
    </article>
  );
}

/** Número com o nome do que ele conta: só o número no selo não dizia o que era. */
function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}
