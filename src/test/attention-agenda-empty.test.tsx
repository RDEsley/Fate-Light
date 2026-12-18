import { render, screen } from "@testing-library/react";

import { AttentionAgenda } from "@/app/dashboard/attention-agenda";

describe("attention agenda sem alertas", () => {
  it("mostra a prévia de tudo em ordem com o bichinho ao abrir o bloco", () => {
    const { container } = render(<AttentionAgenda money={null} rows={[]} summary="" total={0} />);

    expect(screen.getByRole("button", { name: /recolher detalhes/i })).toBeInTheDocument();
    expect(screen.getByText("Tudo em ordem")).toBeInTheDocument();
    expect(container.querySelector(".sleepy-critter")).toHaveAttribute("aria-hidden", "true");
  });
});
