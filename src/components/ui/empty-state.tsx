import type { ReactNode } from "react";

import { Icon, type IconName } from "@/components/ui/icon";

/**
 * Lista sem nada para mostrar. O texto diz o motivo (nada cadastrado ou filtro sem resultado) e
 * `action` leva ao próximo passo: cadastrar o primeiro ou limpar os filtros.
 */
export function EmptyState({
  action,
  children,
  className,
  icon,
  title,
}: {
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  icon: IconName;
  title: string;
}) {
  return (
    <section className={className ? `empty-state ${className}` : "empty-state"}>
      <span className="empty-state__icon">
        <Icon name={icon} />
      </span>
      <strong>{title}</strong>
      <p>{children}</p>
      {action ? <div className="empty-state__action">{action}</div> : null}
    </section>
  );
}
