/**
 * O bichinho do Fate Light cochilando: aparece quando não há nada pedindo atenção
 * (notificações e alertas do painel). Decorativo; o texto ao lado diz o que importa.
 */
export function SleepyMascot() {
  return (
    <span aria-hidden="true" className="sleepy-critter">
      <span className="sleepy-critter__z">Z</span>
      <span className="sleepy-critter__z">z</span>
      <span className="sleepy-critter__z">Z</span>
      <span className="sleepy-critter__body">
        <i />
        <i />
      </span>
      <span className="sleepy-critter__shadow" />
    </span>
  );
}

/**
 * Selo animado do "Tudo em dia": um círculo que se fecha, o visto que se desenha e um halo
 * que respira devagar. Decorativo; sem movimento quando o sistema pede menos animação.
 */
export function AllClearBadge() {
  return (
    <span aria-hidden="true" className="all-clear-badge">
      <span className="all-clear-badge__halo" />
      <svg focusable="false" viewBox="0 0 48 48">
        <circle className="all-clear-badge__ring" cx="24" cy="24" r="20" />
        <path className="all-clear-badge__check" d="m15.5 24.5 6 6 11-12" />
      </svg>
    </span>
  );
}
