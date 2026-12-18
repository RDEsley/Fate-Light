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
