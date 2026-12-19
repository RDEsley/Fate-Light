import { Icon } from "@/components/ui/icon";
import { buildSupportWhatsAppUrl, supportContact } from "@/lib/support/contact";

export function SupportContactPanel() {
  const whatsappHref = buildSupportWhatsAppUrl();

  return (
    <section className="panel-card" id="suporte">
      <div className="section-heading mb-4">
        <span className="section-heading__icon bg-positive-soft text-positive">
          <Icon name="phone" />
        </span>
        <div>
          <h2>Suporte Fate Eight</h2>
          <p>Atendimento pelo WhatsApp: {supportContact.phoneDisplay}</p>
        </div>
      </div>

      <div className="support-contact">
        <p className="text-muted text-sm">A conversa já abre com esta mensagem:</p>
        <blockquote className="support-contact__preview">
          {supportContact.whatsappMessage}
        </blockquote>
        <a
          className="button button--primary w-fit"
          href={whatsappHref}
          rel="noreferrer noopener"
          target="_blank"
        >
          <Icon className="size-4" name="phone" />
          Falar no WhatsApp
        </a>
      </div>
    </section>
  );
}
