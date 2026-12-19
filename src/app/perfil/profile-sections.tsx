"use client";

import { useState, type ReactNode } from "react";

import { useLocationHash } from "@/lib/navigation/use-location-hash";

export type ProfileSection = { content: ReactNode; id: string };

/**
 * Uma seção do perfil por vez, escolhida pela âncora do menu (`/perfil#suporte`). A seção só é
 * montada na primeira visita, o que evita carregar o captcha à toa, e depois fica escondida em
 * vez de sair: o que foi digitado continua lá ao voltar.
 */
export function ProfileSections({ sections }: { sections: ProfileSection[] }) {
  const hash = useLocationHash().slice(1);
  const active = sections.find(({ id }) => id === hash)?.id ?? sections[0]?.id ?? "";
  const [visited, setVisited] = useState([active]);
  if (!visited.includes(active)) setVisited([...visited, active]);

  return sections.map(({ content, id }) =>
    id === active || visited.includes(id) ? (
      <div hidden={id !== active} key={id}>
        {content}
      </div>
    ) : null,
  );
}
