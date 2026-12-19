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
 * Broto do "Tudo em dia": um vasinho sorridente que faz embaixadinha com a estrela da marca.
 * Decorativo; fica parado quando o sistema pede menos animação.
 */
export function HappySprout() {
  return (
    <span aria-hidden="true" className="happy-sprout">
      <svg focusable="false" viewBox="0 0 96 96">
        <ellipse className="happy-sprout__shadow" cx="48" cy="90" rx="22" ry="4" />
        <path className="happy-sprout__sparkle" d="m16 30 2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
        <path
          className="happy-sprout__sparkle"
          d="m81 22 1.7 4.3L87 28l-4.3 1.7L81 34l-1.7-4.3L75 28l4.3-1.7z"
        />
        <path
          className="happy-sprout__sparkle"
          d="m83 52 1.5 3.5L88 57l-3.5 1.5L83 62l-1.5-3.5L78 57l3.5-1.5z"
        />
        <g className="happy-sprout__body">
          <path className="happy-sprout__stem" d="M48 60V46" />
          <path className="happy-sprout__leaf" d="M48 49c-3-12-13-17-25-15 1 11 11 18 25 15z" />
          <path
            className="happy-sprout__leaf happy-sprout__leaf--right"
            d="M48 49c3-12 13-17 25-15-1 11-11 18-25 15z"
          />
          <path
            className="happy-sprout__pot"
            d="M29 62h38l-3.5 22a7 7 0 0 1-7 6h-17a7 7 0 0 1-7-6z"
          />
          <rect className="happy-sprout__rim" height="8" rx="4" width="44" x="26" y="57" />
          <circle className="happy-sprout__eye" cx="41" cy="73" r="2.6" />
          <circle className="happy-sprout__eye" cx="55" cy="73" r="2.6" />
          <path className="happy-sprout__smile" d="M43.5 77h9a4.5 4.5 0 0 1-9 0z" />
          <circle className="happy-sprout__cheek" cx="36.5" cy="78" r="2.4" />
          <circle className="happy-sprout__cheek" cx="59.5" cy="78" r="2.4" />
        </g>
        <path
          className="happy-sprout__star"
          d="m48 18 3.1 6.3 6.9 1-5 4.9 1.2 6.900L48 33.900l-6.2 3.2 1.200-6.900-5-4.9 6.900-1z"
        />
      </svg>
    </span>
  );
}
