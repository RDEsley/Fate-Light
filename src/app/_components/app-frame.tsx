"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Route } from "next";
import { useEffect, useState, type ReactNode } from "react";

import { signOut } from "@/app/(auth)/actions";
import { leaveGuestMode } from "@/app/(auth)/guest-actions";
import { BrandMark } from "@/components/brand-mark";
import { GuestGuard } from "@/components/guest-guard";
import { DonationInvite } from "@/features/support/donation-invite";
import { restoreCard } from "@/features/support/invite";
import { DisclosureAutoScroll } from "@/components/ui/disclosure-auto-scroll";
import { Icon, type IconName } from "@/components/ui/icon";
import { SleepyMascot } from "@/components/ui/mascot";
import { SearchInput } from "@/components/ui/search-input";
import type { AttentionItem } from "@/features/alerts/attention";
import { clearAssistantStorage } from "@/features/assistant/history";
import { getInitials } from "@/lib/profile/initials";

import { AssistantPanel } from "./assistant/assistant-panel";
import { ProductTour } from "./product-tour";
import { FullscreenToggle } from "./fullscreen-toggle";
import { FinancialPrivacyToggle } from "./financial-privacy";

type NavItem = { href: Route; icon: IconName; label: string };

type NavEntry = NavItem & { children?: NavItem[] };
type NavGroup = { items: NavEntry[]; label: string | null };

const overviewItem: NavItem = { href: "/dashboard", icon: "dashboard", label: "Visão geral" };
const clientsItem: NavItem = { href: "/clientes", icon: "users", label: "Clientes" };
const servicesItem: NavItem = { href: "/servicos", icon: "briefcase", label: "Serviços" };
const chargesItem: NavItem = { href: "/cobrancas", icon: "receipt", label: "Cobranças" };

/**
 * Menu principal, por assunto: o dinheiro, o que é cadastrado e o que apoia o uso do sistema.
 * Produtos próprios é uma variação de Serviços e só aparece com a seção aberta.
 */
const navigation: NavGroup[] = [
  { items: [overviewItem], label: null },
  {
    items: [
      chargesItem,
      { href: "/despesas", icon: "wallet", label: "Despesas" },
      { href: "/financeiro" as Route, icon: "swap", label: "Planejamento" },
      { href: "/extrato", icon: "table", label: "Extrato" },
    ],
    label: "Financeiro",
  },
  {
    items: [
      clientsItem,
      {
        ...servicesItem,
        children: [{ href: "/produtos" as Route, icon: "trend-up", label: "Produtos próprios" }],
      },
      { href: "/dominios", icon: "globe", label: "Domínios" },
    ],
    label: "Cadastros",
  },
  {
    items: [
      { href: "/alertas", icon: "bell", label: "Alertas" },
      { href: "/relatorios", icon: "file", label: "Relatórios" },
      { href: "/importar", icon: "upload", label: "Importar dados" },
    ],
    label: "Sistema",
  },
];

/** Ficam na barra do celular; o resto abre em "Mais". */
const mobileTabs = [overviewItem, clientsItem, servicesItem, chargesItem];

function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

const adminItem: NavEntry = { href: "/admin", icon: "shield", label: "Administração" };

const shellKey = "fate-light:shell";
const dismissedKey = "fate-light:dismissed-alerts";

/**
 * Chave de uma notificação dispensada. Leva prazo e gravidade junto do id: se a situação
 * muda (o vencimento passa, a data é remarcada), o aviso volta ao sino em vez de sumir de vez.
 */
export function dismissalKey({
  date,
  id,
  severity,
}: Pick<AttentionItem, "date" | "id" | "severity">) {
  return `${id}|${severity}|${date}`;
}

export type ShellIdentity = {
  attentionTotal: number;
  fullName: string;
  guest: boolean;
  platformAdmin: boolean;
  workspaceName: string;
};

let shellCache: { raw: string | null; value: ShellIdentity | null } | null = null;

/** Quem está usando o sistema, como visto na última tela aberta nesta aba. */
export function readShellIdentity(): ShellIdentity | null {
  try {
    const raw = window.sessionStorage.getItem(shellKey);
    // Mesma referência enquanto o texto não muda: o React compara por identidade.
    if (shellCache?.raw === raw) return shellCache.value;
    const parsed = raw ? (JSON.parse(raw) as Partial<ShellIdentity>) : null;
    const value = parsed
      ? {
          attentionTotal: Number(parsed.attentionTotal) || 0,
          fullName: String(parsed.fullName ?? ""),
          guest: Boolean(parsed.guest),
          platformAdmin: Boolean(parsed.platformAdmin),
          workspaceName: String(parsed.workspaceName ?? ""),
        }
      : null;
    shellCache = { raw, value };
    return value;
  } catch {
    return null;
  }
}

export function AppFrame({
  actions,
  assistant = false,
  attentionItems,
  attentionTotal,
  avatarUrl = null,
  children,
  description,
  fullName,
  guest = false,
  loading = false,
  platformAdmin = false,
  title,
  workspaceName,
}: {
  actions?: ReactNode;
  /** O assistente está disponível nesta sessão; sem ele, o topo não mostra o botão. */
  assistant?: boolean;
  attentionItems: AttentionItem[];
  attentionTotal: number;
  /** URL assinada e curta da foto de perfil; sem ela o topo mostra as iniciais. */
  avatarUrl?: null | string;
  children: ReactNode;
  description: string;
  fullName: string;
  /** Modo visitante: dados fictícios, nenhuma ação é enviada. */
  guest?: boolean;
  /** Moldura da tela de carregamento: só menu e barra do topo, sem título nem tutorial. */
  loading?: boolean;
  /** Administrador da plataforma (ADR-0041): mostra o atalho da administração. */
  platformAdmin?: boolean;
  title: string;
  workspaceName: string;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(attentionItems.length);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setCollapsed(window.localStorage.getItem("fate-light:sidebar") === "collapsed");
      // A moldura de carregamento não conhece os alertas (lista vazia): podar aqui apagava
      // todas as dispensas a cada troca de tela e os avisos voltavam logo em seguida.
      if (loading) return;
      try {
        const seen = new Set<string>(
          JSON.parse(window.localStorage.getItem("fate-light:seen-alerts") ?? "[]"),
        );
        setUnreadCount(attentionItems.filter(({ id }) => !seen.has(id)).length);
      } catch {
        setUnreadCount(attentionItems.length);
      }
      try {
        const stored = new Set<string>(
          JSON.parse(window.localStorage.getItem(dismissedKey) ?? "[]"),
        );
        // Só guarda o que ainda está aberto: alerta resolvido não ocupa espaço para sempre.
        const current = new Set(attentionItems.map(dismissalKey));
        const kept = new Set([...stored].filter((key) => current.has(key)));
        window.localStorage.setItem(dismissedKey, JSON.stringify([...kept]));
        setDismissed(kept);
        setUnreadCount((count) =>
          Math.min(count, attentionItems.filter((item) => !kept.has(dismissalKey(item))).length),
        );
      } catch {
        setDismissed(new Set());
      }
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [attentionItems, loading]);

  // "/" leva à busca de qualquer tela, como em outros sistemas; nunca dentro de um campo.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      const search = document.getElementById("topbar-search");
      if (!(search instanceof HTMLInputElement) || !search.offsetParent) return;
      event.preventDefault();
      search.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // A tela de carregamento reaproveita estes dados para manter nome e contador no lugar.
  useEffect(() => {
    if (loading) return;
    try {
      window.sessionStorage.setItem(
        shellKey,
        JSON.stringify({ attentionTotal, fullName, guest, platformAdmin, workspaceName }),
      );
    } catch {
      // Sem armazenamento da sessão a moldura de carregamento só fica sem nome.
    }
  }, [attentionTotal, fullName, guest, loading, platformAdmin, workspaceName]);

  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      window.localStorage.setItem("fate-light:sidebar", next ? "collapsed" : "expanded");
      return next;
    });
  };
  const notifications = attentionItems.filter((item) => !dismissed.has(dismissalKey(item)));
  const urgentCount = notifications.filter(({ severity }) => severity === "danger").length;
  const dismissNotifications = (items: AttentionItem[]) => {
    const next = new Set(dismissed);
    for (const item of items) next.add(dismissalKey(item));
    setDismissed(next);
    setUnreadCount(0);
    try {
      window.localStorage.setItem(dismissedKey, JSON.stringify([...next]));
    } catch {
      // Sem armazenamento a notificação some só até a próxima tela.
    }
  };
  const markNotificationsSeen = () => {
    window.localStorage.setItem(
      "fate-light:seen-alerts",
      JSON.stringify(attentionItems.map(({ id }) => id)),
    );
    setUnreadCount(0);
  };

  return (
    <main className="app-frame text-foreground min-h-screen">
      <DisclosureAutoScroll />
      {guest ? <GuestGuard /> : null}
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:z-[90] focus:m-3 focus:rounded-lg focus:bg-white focus:p-3"
        href="#conteudo"
      >
        Pular para o conteúdo
      </a>

      {mobileOpen ? (
        <button
          aria-label="Fechar menu"
          className="fixed inset-0 z-40 bg-slate-950/25 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          type="button"
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[17.5rem] flex-col border-r-2 border-slate-700/15 bg-[#fdfcf7] p-4 shadow-[8px_0_32px_-25px_rgba(37,50,58,.45)] transition-[width,transform] duration-200 ${collapsed ? "lg:w-[5.5rem]" : "lg:w-[17.5rem]"} ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        <div className="flex min-h-14 items-center justify-between gap-2 px-1">
          <BrandMark compact={collapsed} />
          <button
            aria-label="Fechar menu"
            className="hover:bg-brand-soft grid size-10 place-items-center rounded-xl lg:hidden"
            onClick={() => setMobileOpen(false)}
            type="button"
          >
            <Icon name="x" />
          </button>
        </div>

        <nav aria-label="Navegação principal" className="main-nav">
          {navigation.map((group, index) => (
            <div className="main-nav__group" key={group.label ?? "inicio"}>
              {group.label ? (
                <p className={collapsed ? "sr-only" : "main-nav__title"} id={`nav-group-${index}`}>
                  {group.label}
                </p>
              ) : null}
              <ul aria-labelledby={group.label ? `nav-group-${index}` : undefined}>
                {(platformAdmin && group.label === "Sistema"
                  ? [...group.items, adminItem]
                  : group.items
                ).map((item) => {
                  const children = item.children ?? [];
                  const active = isActivePath(pathname, item.href);
                  const sectionOpen =
                    active || children.some((child) => isActivePath(pathname, child.href));
                  return (
                    <li key={item.href}>
                      <Link
                        aria-current={active ? "page" : undefined}
                        className="main-nav__item"
                        data-collapsed={collapsed ? "" : undefined}
                        data-tour={`nav-${item.href.slice(1)}`}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        title={collapsed ? item.label : undefined}
                      >
                        <Icon className="size-5 shrink-0" name={item.icon} />
                        {!collapsed ? <span>{item.label}</span> : null}
                        {item.href === "/alertas" && attentionTotal ? (
                          <span
                            className={`${collapsed ? "absolute top-0 right-1" : "ml-auto"} bg-negative grid min-w-5 place-items-center rounded-full px-1.5 text-[0.65rem] leading-5 text-white`}
                          >
                            {attentionTotal > 99 ? "99+" : attentionTotal}
                          </span>
                        ) : null}
                      </Link>
                      {sectionOpen && children.length ? (
                        <ul className={collapsed ? "mt-1 space-y-1" : "nav-subitems"}>
                          {children.map((child) => {
                            const childActive = isActivePath(pathname, child.href);
                            return (
                              <li key={child.href}>
                                <Link
                                  aria-current={childActive ? "page" : undefined}
                                  className="nav-subitem"
                                  data-collapsed={collapsed ? "" : undefined}
                                  href={child.href}
                                  onClick={() => setMobileOpen(false)}
                                  title={collapsed ? child.label : undefined}
                                >
                                  <Icon className="size-[1.1rem] shrink-0" name={child.icon} />
                                  {!collapsed ? <span>{child.label}</span> : null}
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="main-nav__footer">
          {/* O visitante da demonstração e a moldura de carregamento não recebem o convite. */}
          {guest || loading ? null : <DonationInvite compact={collapsed} />}
          <button
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            className="text-muted hover:bg-brand-soft hidden min-h-11 w-full items-center gap-3 rounded-xl px-3 font-bold lg:flex"
            onClick={toggleCollapsed}
            type="button"
          >
            <Icon
              className={`size-5 transition-transform ${collapsed ? "rotate-180" : ""}`}
              name="arrow-down"
            />
            {!collapsed ? <span>Recolher menu</span> : null}
          </button>
        </div>
      </aside>

      <div
        className={`assistant-push min-h-screen transition-[padding] duration-200 ${collapsed ? "lg:pl-[5.5rem]" : "lg:pl-[17.5rem]"}`}
      >
        <header className="border-line/90 sticky top-0 z-30 flex min-h-16 items-center gap-3 border-b bg-[#f3f2ec]/90 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <button
            aria-label="Abrir menu"
            className="cartoon-card grid size-10 place-items-center lg:hidden"
            onClick={() => setMobileOpen(true)}
            type="button"
          >
            <Icon name="menu" />
          </button>

          {/* Busca e assistente lado a lado: os dois são "encontrar ou perguntar algo". */}
          <div className="topbar-find">
            <Link
              aria-label="Buscar no sistema"
              className="cartoon-card grid size-10 shrink-0 place-items-center sm:hidden"
              href={"/busca" as Route}
            >
              <Icon name="search" />
            </Link>
            <form
              action="/busca"
              aria-label="Buscar no sistema"
              className="topbar-search"
              method="get"
              role="search"
            >
              <Icon className="topbar-search__icon" name="search" />
              <SearchInput
                aria-keyshortcuts="/"
                aria-label="Buscar no sistema"
                className="topbar-search__input"
                id="topbar-search"
                name="q"
                placeholder="Buscar cliente, cobrança, despesa, domínio..."
              />
              <kbd aria-hidden="true" className="topbar-search__key">
                /
              </kbd>
            </form>
            {assistant ? (
              <AssistantPanel fullName={fullName} guest={guest} workspaceName={workspaceName} />
            ) : null}
          </div>

          {/* O painel de notificações ancora na borda direita deste grupo, e não no sino,
              para abrir sempre logo abaixo do bloco da conta. */}
          <div className="relative ml-auto flex items-center gap-2">
            <details className="group" data-tour="notifications">
              <summary
                className="cartoon-card relative grid size-10 cursor-pointer place-items-center"
                onClick={markNotificationsSeen}
                role="button"
              >
                <Icon name="bell" />
                {/* Nome em texto oculto, não em aria-label: o selo mostra "9+" e um rótulo
                    diferente do que se vê quebra o comando de voz (WCAG 2.5.3). */}
                <span className="sr-only">
                  Notificações: {unreadCount} novas, {attentionTotal} abertas
                </span>
                {unreadCount ? (
                  <span
                    aria-hidden="true"
                    className="bg-negative absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full border-2 border-[#f3f2ec] px-1 text-[0.62rem] leading-4 font-black text-white"
                  >
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                ) : null}
              </summary>
              <div className="panel-card absolute top-[calc(100%+0.65rem)] right-0 z-40 w-[min(22rem,calc(100vw-2rem))] p-0!">
                <div className="flex items-center justify-between gap-3 border-b p-4">
                  <div>
                    <p className="font-black">Central de atenção</p>
                    <p className="text-muted text-xs">
                      {urgentCount
                        ? `${urgentCount} urgente${urgentCount === 1 ? "" : "s"}`
                        : "Tudo sob controle"}
                    </p>
                  </div>
                  {notifications.length ? (
                    <div className="flex items-center gap-2">
                      <span className="bg-brand-soft text-brand-strong rounded-full px-2.5 py-1 text-xs font-bold">
                        {notifications.length}
                      </span>
                      <button
                        className="notification-clear"
                        onClick={() => dismissNotifications(notifications)}
                        type="button"
                      >
                        <Icon className="size-3.5" name="check" />
                        Limpar tudo
                      </button>
                    </div>
                  ) : null}
                </div>
                <div className="max-h-80 overflow-auto p-2">
                  {notifications.length ? (
                    <ul aria-label="Notificações">
                      {notifications.map((item) => (
                        <li className="notification-item" key={item.id}>
                          <Link
                            className="hover:bg-brand-soft flex min-w-0 flex-1 gap-3 rounded-xl p-3 pr-11"
                            href={item.href}
                          >
                            <span
                              className={`${item.severity === "danger" ? "bg-negative-soft text-negative" : "bg-warning-soft text-warning"} grid size-9 shrink-0 place-items-center rounded-xl`}
                            >
                              <Icon className="size-4" name="alert" />
                            </span>
                            <span className="min-w-0">
                              <strong className="line-clamp-2 text-sm">{item.title}</strong>
                              <small className="text-muted mt-1 block truncate">{item.meta}</small>
                            </span>
                          </Link>
                          <button
                            aria-label={`Dispensar notificação: ${item.title}`}
                            className="notification-dismiss"
                            onClick={() => dismissNotifications([item])}
                            title="Dispensar"
                            type="button"
                          >
                            <Icon className="size-4" name="x" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <NotificationsEmpty />
                  )}
                </div>
                <Link
                  className="text-brand-strong block border-t p-3 text-center text-sm font-black"
                  href="/alertas"
                >
                  Ver todos os alertas
                </Link>
              </div>
            </details>

            <details className="group relative">
              <summary
                className="hover:bg-brand-soft flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-1.5 sm:px-2"
                role="button"
              >
                {avatarUrl ? (
                  // URL assinada e curta: o otimizador de imagens não a cacheia (ADR-0003).
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    alt=""
                    className="border-violet/25 size-9 rounded-xl border-2 object-cover"
                    src={avatarUrl}
                  />
                ) : (
                  <span className="bg-violet-soft text-violet border-violet/25 grid size-9 place-items-center rounded-xl border-2 text-xs font-black">
                    {getInitials(fullName)}
                  </span>
                )}
                <span className="hidden max-w-36 truncate text-sm font-black md:block">
                  {fullName}
                </span>
                <Icon className="text-muted hidden size-4 md:block" name="chevron-down" />
                {/* Depois do texto visível, para o nome acessível conter o que se vê. */}
                <span className="sr-only">Abrir menu do perfil</span>
              </summary>
              <div className="panel-card absolute top-[calc(100%+0.65rem)] right-0 z-40 w-64 p-2!">
                <div className="border-b px-3 py-2">
                  <p className="truncate text-sm font-black">{fullName}</p>
                  <p className="text-muted truncate text-xs">{workspaceName}</p>
                </div>
                <ProfileLink href="/perfil" icon="user" label="Perfil e sistema" />
                <ProfileLink
                  href="/configuracoes/empresa"
                  icon="building"
                  label="Configurações da empresa"
                />
                <ProfileLink href="/apoiar" icon="sparkles" label="Apoiar o Fate Light" />
                {/* Preferências de visualização: valores em dinheiro e tela cheia. A acessibilidade
                    está fora da barra por ora; os ajustes do sistema seguem o navegador. */}
                <div className="border-t pt-1">
                  <FinancialPrivacyToggle variant="menu" />
                </div>
                {/* Tela cheia pouco serve no celular. */}
                <span className="hidden sm:contents">
                  <FullscreenToggle variant="menu" />
                </span>
                {platformAdmin ? (
                  <ProfileLink href="/admin" icon="shield" label="Administração" />
                ) : null}
                <form
                  action={guest ? leaveGuestMode : signOut}
                  className="border-t pt-1"
                  data-guest-allowed=""
                  onSubmit={() => {
                    if (!guest) restoreCard();
                    // As conversas do assistente ficam só neste navegador: sair as apaga.
                    try {
                      clearAssistantStorage(window.localStorage);
                    } catch {
                      // Sem armazenamento, não há histórico a apagar.
                    }
                  }}
                >
                  <button
                    className="text-negative hover:bg-negative-soft flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-bold"
                    type="submit"
                  >
                    <Icon className="size-4" name="logout" />{" "}
                    {guest ? "Sair do modo visitante" : "Sair"}
                  </button>
                </form>
              </div>
            </details>
          </div>
        </header>

        {/* pb-24: no celular, reserva o espaço da navegação fixa de baixo para que ela não cubra
            a última ação da página (ex.: "Criar cobrança avulsa"). */}
        <section
          className="mx-auto w-full max-w-[92rem] px-4 pt-4 pb-24 sm:px-6 sm:pt-5 lg:px-8"
          id="conteudo"
        >
          {guest ? (
            <aside aria-label="Modo visitante" className="guest-banner">
              <span className="guest-banner__icon">
                <Icon className="size-4" name="eye" />
              </span>
              <p>
                <strong>Você está no modo visitante.</strong> Os dados são fictícios e nada pode ser
                alterado.
              </p>
              <span className="guest-banner__actions">
                <Link className="button button--primary button--small" href="/cadastro">
                  Criar conta
                </Link>
                <Link className="button button--ghost button--small" href="/login">
                  Entrar
                </Link>
              </span>
            </aside>
          ) : null}
          {/* Acima do conteúdo: a animação de entrada cria um contexto de empilhamento em cada
              bloco, e o menu aberto pelas ações do topo ficava por baixo da lista. */}
          <div className="page-header" data-animate="enter" hidden={loading}>
            <div className="page-header__text">
              <div className="page-header__title">
                <h1>{title}</h1>
                {/* No celular o nome da empresa fica só no menu do perfil, para não gastar linha. */}
                <p className="page-eyebrow">
                  <span className="page-eyebrow__dot" /> {workspaceName}
                </p>
              </div>
              <p className="page-header__description">{description}</p>
            </div>
            {actions ? <div className="page-actions max-w-full">{actions}</div> : null}
          </div>
          <div data-animate="enter">{children}</div>
        </section>
      </div>

      <nav
        aria-label="Navegação móvel"
        className="fixed inset-x-3 bottom-3 z-30 grid grid-cols-5 rounded-2xl border-2 border-slate-700/15 bg-white/95 p-1.5 shadow-xl backdrop-blur lg:hidden"
      >
        {mobileTabs.map((item) => (
          <Link
            className={`${pathname.startsWith(item.href) ? "bg-brand-soft text-brand-strong" : "text-muted"} flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[0.7rem] font-bold tracking-tight whitespace-nowrap`}
            href={item.href}
            key={item.href}
          >
            <Icon className="size-4" name={item.icon} /> {item.label}
          </Link>
        ))}
        {/* Nas telas que só o menu completo alcança, "Mais" mostra onde a pessoa está. */}
        <button
          className={`${mobileTabs.some((item) => isActivePath(pathname, item.href)) ? "text-muted" : "bg-brand-soft text-brand-strong"} flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[0.7rem] font-bold tracking-tight whitespace-nowrap`}
          onClick={() => setMobileOpen(true)}
          type="button"
        >
          <Icon className="size-4" name="menu" /> Mais
        </button>
      </nav>
      {/* Os passos falam "deste painel": em outra tela o tutorial cobria o que foi aberto por
          um link direto, até uma janela já em uso. */}
      {!loading && pathname === "/dashboard" ? <ProductTour /> : null}
    </main>
  );
}

/** Sino vazio: o bichinho do carregamento tira um cochilo e solta uns "Z" pelo ar. */
function NotificationsEmpty() {
  return (
    <div className="notifications-empty">
      <SleepyMascot />
      <p className="mt-3 font-black">Tudo em ordem.</p>
      <p className="text-muted mt-1 text-xs">Nenhuma notificação por aqui.</p>
    </div>
  );
}

function ProfileLink({ href, icon, label }: { href: Route; icon: IconName; label: string }) {
  return (
    <Link
      className="hover:bg-brand-soft mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold"
      href={href}
    >
      <Icon className="text-muted size-4" name={icon} /> {label}
    </Link>
  );
}
