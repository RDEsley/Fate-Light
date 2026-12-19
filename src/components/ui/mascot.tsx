export type MascotMood = "happy" | "sleepy" | "watchful" | "winking";

/**
 * O bichinho do Fate Light, um humor por lugar: cochila no sino, comemora no painel, fica de
 * vigia em Alertas e pisca enquanto manda o aviãozinho em Relatórios. O corpo é sempre o mesmo;
 * só mudam rosto, orelhas e gesto. Decorativo: o texto ao lado diz o que importa.
 */
export function Mascot({ mood }: { mood: MascotMood }) {
  return (
    <span aria-hidden="true" className="sleepy-critter" data-mood={mood}>
      {mood === "sleepy" ? (
        <>
          <span className="sleepy-critter__z">Z</span>
          <span className="sleepy-critter__z">z</span>
          <span className="sleepy-critter__z">Z</span>
        </>
      ) : null}
      {mood === "happy" ? (
        <>
          <span className="sleepy-critter__spark" />
          <span className="sleepy-critter__spark" />
          <span className="sleepy-critter__spark" />
        </>
      ) : null}
      {mood === "winking" ? <span className="sleepy-critter__plane" /> : null}
      <span className="sleepy-critter__body">
        <i />
        <i />
        {mood === "sleepy" ? null : <b />}
      </span>
      <span className="sleepy-critter__shadow" />
    </span>
  );
}
