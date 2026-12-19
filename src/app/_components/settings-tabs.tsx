"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useRef, type MouseEvent } from "react";

import { Icon, type IconName } from "@/components/ui/icon";
import { pushHash, useLocationHash } from "@/lib/navigation/use-location-hash";

type SettingsTab = {
  description: string;
  /** Título do bloco; só aparece na primeira aba de cada grupo. */
  group?: string;
  href: Route;
  icon: IconName;
  label: string;
  /** Âncora dentro da própria página, marcada como ativa junto com a rota base. */
  section?: string;
};

const tabs: SettingsTab[] = [
  {
    description: "Nome, contato e localização",
    href: "/perfil",
    icon: "user",
    label: "Meu perfil",
  },
  {
    description: "Antecedência dos avisos",
    href: "/perfil#alertas",
    icon: "bell",
    label: "Alertas",
    section: "/perfil",
  },
  {
    description: "Trocar senha da conta",
    href: "/perfil#seguranca",
    icon: "shield",
    label: "Segurança",
    section: "/perfil",
  },
  {
    description: "WhatsApp da Fate Eight",
    href: "/perfil#suporte",
    icon: "phone",
    label: "Suporte",
    section: "/perfil",
  },
  {
    description: "Animações do sistema",
    href: "/perfil#experiencia",
    icon: "sparkles",
    label: "Experiência",
    section: "/perfil",
  },
  {
    description: "Exportação e exclusão de conta",
    href: "/perfil#privacidade",
    icon: "info",
    label: "Privacidade",
    section: "/perfil",
  },
  {
    group: "Empresa",
    description: "Dados e preferências da empresa",
    href: "/configuracoes/empresa",
    icon: "building",
    label: "Empresa",
  },
  {
    group: "Empresa",
    description: "Tudo o que já aconteceu",
    href: "/historico",
    icon: "history",
    label: "Histórico",
  },
  {
    group: "Avançado",
    description: "Mensagem de cobrança e envio",
    href: "/configuracoes/whatsapp",
    icon: "message",
    label: "WhatsApp",
  },
  {
    group: "Avançado",
    description: "Importação de relatórios pelo agente",
    href: "/configuracoes/api",
    icon: "link",
    label: "Chaves de API",
  },
];

function tabHash(tab: SettingsTab) {
  const index = tab.href.indexOf("#");
  return index === -1 ? "" : tab.href.slice(index);
}

export function SettingsTabs() {
  const pathname = usePathname();
  // `usePathname` descarta a âncora, e é ela que separa as seções de /perfil.
  const hash = useLocationHash();

  // No celular as abas rolam de lado: a atual entra à vista, sem mexer na rolagem da página.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !current) return;
    const offset = current.getBoundingClientRect().left - nav.getBoundingClientRect().left;
    nav.scrollLeft += offset - (nav.clientWidth - current.offsetWidth) / 2;
  }, [hash, pathname]);

  // Entre seções da mesma página só a âncora muda: não há o que buscar no servidor. Clique com
  // tecla (nova aba) e troca de rota continuam com o navegador.
  const switchSection = (event: MouseEvent, tab: SettingsTab) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (pathname !== (tab.section ?? tab.href)) return;
    event.preventDefault();
    pushHash(tab.href);
  };

  return (
    <nav aria-label="Configurações" className="settings-tabs" ref={navRef}>
      {tabs.map((tab, index) => {
        const group = tab.group ?? "Minha conta";
        const showGroup = index === 0 || group !== (tabs[index - 1]?.group ?? "Minha conta");
        const active = pathname === (tab.section ?? tab.href) && hash === tabHash(tab);
        return (
          <Fragment key={tab.href}>
            {showGroup ? <p className="settings-tabs__group">{group}</p> : null}
            <Link
              aria-current={active ? "page" : undefined}
              className="settings-tabs__item"
              href={tab.href}
              onClick={(event) => switchSection(event, tab)}
            >
              <span className="settings-tabs__icon">
                <Icon className="size-4" name={tab.icon} />
              </span>
              <span className="min-w-0">
                <strong>{tab.label}</strong>
                <small>{tab.description}</small>
              </span>
            </Link>
          </Fragment>
        );
      })}
    </nav>
  );
}
