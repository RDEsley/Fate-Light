import { fireEvent, render, screen } from "@testing-library/react";

import { FileField } from "@/components/ui/file-field";
import { Form } from "@/components/ui/form";

describe("FilePicker", () => {
  it("mostra o seletor em português e o nome do arquivo escolhido", () => {
    render(
      <Form action={async () => {}}>
        <FileField
          accept=".pdf"
          label="Nota fiscal"
          maxBytes={1024}
          name="invoice"
          optional
          tooLargeMessage="Grande demais"
        />
      </Form>,
    );
    expect(screen.getByText("Escolher arquivo")).toBeInTheDocument();
    expect(screen.getByText("Nenhum arquivo escolhido")).toBeInTheDocument();

    const input = screen.getByLabelText(/nota fiscal/i);
    fireEvent.change(input, {
      target: { files: [new File(["%PDF"], "nota-dezembro.pdf", { type: "application/pdf" })] },
    });
    expect(screen.getByText("nota-dezembro.pdf")).toBeInTheDocument();
  });
});
