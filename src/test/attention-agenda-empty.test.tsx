import { render, screen } from "@testing-library/react";

import { AttentionAgenda } from "@/app/dashboard/attention-agenda";

describe("attention agenda sem alertas", () => {
  it("mostra a prévia de tudo em dia com o bichinho do sistema ao abrir o bloco", () => {
    const { container } = render(<AttentionAgenda money={null} rows={[]} summary="" total={0} />);

    expect(screen.getByRole("button", { name: /recolher detalhes/i })).toBeInTheDocument();
    expect(screen.getByText("Tudo em dia")).toBeInTheDocument();
    expect(container.querySelector(".sleepy-critter")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector(".sleepy-critter")).toHaveAttribute("data-mood", "happy");
  });

  it("abre com a prévia quando há alertas, mas nenhum atrasado ou da semana", () => {
    render(<AttentionAgenda money={null} rows={[]} summary="2 outros avisos." total={2} />);

    expect(screen.getByText("Tudo em dia")).toBeInTheDocument();
    expect(screen.getByText(/demais avisos estão na central/i)).toBeInTheDocument();
  });
});
