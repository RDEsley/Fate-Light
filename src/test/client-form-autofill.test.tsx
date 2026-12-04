import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

import { ClientForm } from "@/app/clientes/client-form";
import type { ActionState } from "@/lib/forms/action-state";

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

// RegressÃ£o: o navegador preenchia "Nome" com o nome do prÃ³prio usuÃ¡rio (autofill de
// `name="name"`). Os dados sÃ£o do cliente, nunca do usuÃ¡rio logado.
describe("ClientForm autofill", () => {
  it("desliga o preenchimento automÃ¡tico nos dados do cliente", () => {
    const { container } = render(
      <ClientForm action={vi.fn()} cancelHref="/clientes" submitLabel="Salvar cliente" />,
    );
    for (const name of ["name", "companyName", "email", "phone", "website"]) {
      const field = container.querySelector(`[name="${name}"]`);
      expect(field, name).toHaveAttribute("autocomplete", "off");
    }
  });

  it("envia exatamente o que foi digitado", async () => {
    const user = userEvent.setup();
    const action = vi.fn<(state: ActionState, data: FormData) => Promise<ActionState>>(async () => ({
      fieldErrors: {},
      message: undefined,
      status: "idle" as const,
      values: {},
    }));
    render(<ClientForm action={action} cancelHref="/clientes" submitLabel="Salvar cliente" />);

    await user.type(screen.getByLabelText(/^Nome/), "Cliente FictÃ­cio Ltda");
    await user.type(screen.getByLabelText(/^E-mail/), "contato@exemplo.test");
    await user.click(screen.getByRole("button", { name: "Salvar cliente" }));

    const data = action.mock.calls[0]?.[1];
    expect(data?.get("name")).toBe("Cliente FictÃ­cio Ltda");
    expect(data?.get("email")).toBe("contato@exemplo.test");
  });
});
