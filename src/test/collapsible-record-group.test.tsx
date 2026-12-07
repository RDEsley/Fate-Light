import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { CollapsibleRecordGroup } from "@/components/ui/collapsible-record-group";

describe("bloco recolhível de pagas", () => {
  beforeEach(() => window.localStorage.clear());

  it("recolhe, guarda a escolha e mostra de novo", async () => {
    const { unmount } = render(
      <CollapsibleRecordGroup count={2} storageKey="expenses-paid" title="Pagas">
        <p>Linha paga</p>
      </CollapsibleRecordGroup>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Pagas/ }));
    expect(screen.queryByText("Linha paga")).not.toBeInTheDocument();
    unmount();

    render(
      <CollapsibleRecordGroup count={2} storageKey="expenses-paid" title="Pagas">
        <p>Linha paga</p>
      </CollapsibleRecordGroup>,
    );
    await screen.findByRole("button", { expanded: false, name: /Pagas/ });
  });

  it("abre quando o registro citado por um alerta está dentro", async () => {
    window.localStorage.setItem("fate-light:list-group:expenses-paid", "closed");
    render(
      <CollapsibleRecordGroup count={1} forceOpen storageKey="expenses-paid" title="Pagas">
        <p>Linha paga</p>
      </CollapsibleRecordGroup>,
    );
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(screen.getByText("Linha paga")).toBeInTheDocument();
  });
});
