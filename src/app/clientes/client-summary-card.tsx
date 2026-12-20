"use client";

import type { Route } from "next";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";

import { restoreClient } from "@/app/clientes/actions";
import { ClientCardStatusMenu } from "@/app/clientes/client-card-status-menu";
import { Money } from "@/components/ui/money";
import { Icon, type IconName } from "@/components/ui/icon";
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

/** Contatos sempre à vista; o resto fica atrás de "Mais", para os cards terem a mesma altura. */
const visibleContacts = 2;

type Contact = { href: string; icon: IconName; key: string; label: string; text: string };

/**
 * Card da lista, em quatro faixas com papéis distintos: quem é (nome, responsável e situação),
 * como está (atraso em vermelho ou "em dia"), quanto vale (três números com rótulo) e como
 * falar (contatos). A área vazia abre a ficha; números e contatos são atalhos próprios, com
 * z-index acima do link esticado (sem âncoras aninhadas).
 */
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
  const contacts = buildContacts(phone, email, website, readClientLinks(links) as ClientLink[]);
  const hiddenCount = Math.max(0, contacts.length - visibleContacts);
  const shownContacts = showAllContacts ? contacts : contacts.slice(0, visibleContacts);
  const subtitle = responsibleName || tradeName;
  // "Em dia" só diz algo de quem já tem relação ativa; cliente novo, sem nada, fica sem faixa.
  const hasRelationship = activeServices > 0 || partnership !== null;

  return (
    <article className="cartoon-card client-summary-card flex min-h-52 flex-col p-4 sm:p-5">
      <Link
        aria-label={`Abrir cliente ${name}`}
        className="client-summary-card__stretch"
        href={detailHref}
        tabIndex={-1}
      />
      <div className="client-summary-card__body">
        <header className="client-card-head">
          <span aria-hidden="true" className="client-card-head__avatar">
            {name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <Link className="client-card-head__name" href={detailHref} title={name}>
              {name}
            </Link>
            {/* Empresa em cima, pessoa de contato embaixo; sem responsável, a razão social. */}
            {responsibleName ? (
              <p className="client-card-head__sub" title={`Responsável: ${responsibleName}`}>
                <Icon className="size-3.5 shrink-0" name="user" />
                <span className="sr-only">Responsável: </span>
                <span className="truncate">{responsibleName}</span>
              </p>
            ) : subtitle ? (
              <p className="client-card-head__sub" title={subtitle}>
                <span className="truncate">{subtitle}</span>
              </p>
            ) : null}
          </div>
          {showingArchived ? (
            <span className={statusInfo.className}>
              <Icon className="size-3.5" name={statusInfo.icon} />
              {statusInfo.label}
            </span>
          ) : (
            <ClientCardStatusMenu clientId={clientId} status={status} />
          )}
        </header>

        {overdueCharges ? (
          <Link
            aria-label={`${countLabel(overdueCharges, "vencida", "vencidas")}, ${formatCurrency(overdueAmount)} em atraso. Abrir vencidas`}
            className="client-card-health is-critical"
            href={`/cobrancas?clientId=${clientId}&state=overdue`}
          >
            <Icon className="size-4 shrink-0" name="alert" />
            <span className="min-w-0 flex-1">
              {countLabel(overdueCharges, "vencida", "vencidas")} · <Money value={overdueAmount} />{" "}
              em atraso
            </span>
            <Icon className="size-3.5 shrink-0" name="chevron-right" />
          </Link>
        ) : hasRelationship && !showingArchived ? (
          <p className="client-card-health is-ok">
            <Icon className="size-4 shrink-0" name="check-circle" />
            Em dia com os pagamentos
          </p>
        ) : null}

        <dl className="client-card-metrics">
          <Metric
            ariaLabel={`Já recebido ${formatCurrency(earned)}. Abrir cobranças pagas`}
            href={`/cobrancas?clientId=${clientId}&state=paid`}
            label="Recebido"
            tone={earned > 0 ? "positive" : undefined}
          >
            <Money value={earned} />
          </Metric>
          <Metric
            ariaLabel={`Serviços: ${countLabel(activeServices, "ativo", "ativos")}. Abrir serviços`}
            href={`/clientes/${clientId}#servicos`}
            label="Serviços"
          >
            {activeServices} {activeServices === 1 ? "ativo" : "ativos"}
          </Metric>
          {partnership ? (
            <Metric
              ariaLabel={`${partnership.text}. Abrir histórico de cobranças`}
              href={`/clientes/${clientId}#historico-cobrancas`}
              label="Cliente há"
              title={partnership.title}
            >
              {partnership.text.replace(/^Parceria há /, "")}
            </Metric>
          ) : (
            <div
              className="client-card-metric"
              title="A parceria começa no primeiro pagamento recebido deste cliente"
            >
              <dt>Cliente há</dt>
              <dd className="text-muted">Sem pagamento</dd>
            </div>
          )}
        </dl>

        {entityCount || expiringDomains ? (
          <div className="client-card-signals" aria-label="Outros atalhos">
            {entityCount ? (
              <Link
                aria-label={`${countLabel(entityCount, "empresa/marca", "empresas/marcas")}. Abrir empresas`}
                className="client-card-signal"
                href={`/clientes/${clientId}#empresas`}
                title="Empresas ou marcas cadastradas neste cliente"
              >
                <Icon name="building" /> {entityCount}{" "}
                {entityCount === 1 ? "empresa/marca" : "empresas/marcas"}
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
          </div>
        ) : null}

        {contacts.length || notes ? (
          <div className="client-card-contact" id={moreId}>
            {shownContacts.map((contact) => (
              <a
                href={contact.href}
                key={contact.key}
                {...(contact.href.startsWith("https://")
                  ? { rel: "noreferrer noopener", target: "_blank" }
                  : {})}
                title={contact.label}
              >
                <Icon className="size-3.5 shrink-0" name={contact.icon} />
                <span className="truncate">{contact.text}</span>
              </a>
            ))}
            {hiddenCount || notes ? (
              <div className="client-card-contact__extras">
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
                    <Icon className="size-3.5" name="file" />
                    Tem observações
                  </Link>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="client-card-foot">
          {showingArchived ? (
            <form action={restoreClient}>
              <input name="clientId" type="hidden" value={clientId} />
              <button className="client-card-foot__action" type="submit">
                <Icon className="size-3.5" name="refresh" /> Desarquivar
              </button>
            </form>
          ) : (
            <Link
              className="client-card-foot__action"
              href={`/clientes/${clientId}?action=new-service#servicos`}
            >
              <Icon className="size-3.5" name="plus" /> Novo serviço
            </Link>
          )}
          <Link className="client-card-foot__open" href={detailHref}>
            Abrir ficha <Icon className="size-3.5" name="chevron-right" />
          </Link>
        </div>
      </div>
    </article>
  );
}

function Metric({
  ariaLabel,
  children,
  href,
  label,
  title,
  tone,
}: {
  ariaLabel: string;
  children: ReactNode;
  href: string;
  label: string;
  title?: string;
  tone?: "positive";
}) {
  return (
    <div className="client-card-metric" data-tone={tone}>
      <dt>{label}</dt>
      <dd>
        <Link aria-label={ariaLabel} href={href as Route} title={title}>
          {children}
        </Link>
      </dd>
    </div>
  );
}

/** Telefone e e-mail primeiro: são o que mais se usa direto do card. */
function buildContacts(
  phone: string | null,
  email: string | null,
  website: string | null,
  links: ClientLink[],
): Contact[] {
  const contacts: Contact[] = [];
  if (phone) {
    contacts.push({
      href: `tel:${phone.replace(/[^+\d]/g, "")}`,
      icon: "phone",
      key: "phone",
      label: phone,
      text: phone,
    });
  }
  if (email) {
    contacts.push({
      href: `mailto:${email}`,
      icon: "mail",
      key: "email",
      label: email,
      text: email,
    });
  }
  if (website) {
    contacts.push({
      href: `https://${website}`,
      icon: "globe",
      key: "website",
      label: website,
      text: website,
    });
  }
  links.forEach((link, index) =>
    contacts.push({
      href: `https://${link.url}`,
      icon: "link",
      // O índice evita chave repetida quando o mesmo endereço foi cadastrado duas vezes.
      key: `link-${index}-${link.url}`,
      label: link.url,
      text: link.label,
    }),
  );
  return contacts;
}

/** Número com o nome do que ele conta: só o número no selo não dizia o que era. */
function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}
