import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

vi.mock("@/app/cobrancas/conciliar/actions", () => ({ settleStatementMatches: vi.fn() }));

import { StatementReconciler } from "@/app/cobrancas/conciliar/statement-reconciler";
import type { ReconcilableCharge } from "@/features/reconciliation/match";

const chargeId = "11111111-1111-4111-8111-111111111111";
const pending: ReconcilableCharge[] = [
  {
    amountCents: 100_000,
    clientId: "c",
    clientName: "João Teste",
    description: "Mensalidade dezembro",
    dueDate: "2026-12-10",
    id: chargeId,
    payerNames: ["João Teste"],
    taxId: null,
  },
];

function ofxFile(lines: string) {
  return new File(
    [`OFXHEADER:100\nCHARSET:1252\n<OFX><BANKTRANLIST>${lines}</BANKTRANLIST></OFX>`],
    "extrato.ofx",
  );
}

const credit = (memo: string, amount = "1000.00") =>
  `<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261204<TRNAMT>${amount}<FITID>F1<MEMO>${memo}</STMTTRN>`;

function renderReconciler(readOnly = false) {
  return render(
    <StatementReconciler
      pending={pending}
      readOnly={readOnly}
      settled={[]}
      since="2026-06-07"
      today="2026-12-04"
    />,
  );
}

describe("conciliação do extrato na tela", () => {
  it("pré-marca a entrada segura e envia só a baixa confirmada", async () => {
    const user = userEvent.setup();
    const { container } = renderReconciler();
    await user.upload(
      screen.getByLabelText(/Arquivo do extrato/),
      ofxFile(credit("PIX TRANSF JOAO TESTE04/12")),
    );

    expect(await screen.findByText("Encontrada")).toBeInTheDocument();
    const checkbox = screen.getByRole("checkbox", { name: /Dar baixa: PIX TRANSF JOAO/ });
    expect(checkbox).toBeChecked();
    expect(container.querySelector('input[name="chargeId"]')).toHaveValue(chargeId);
    expect(container.querySelector('input[name="amountCents"]')).toHaveValue("100000");
    expect(container.querySelector('input[name="paidOn"]')).toHaveValue("2026-12-04");
    expect(screen.getByRole("button", { name: "Dar baixa" })).toBeEnabled();

    // Desmarcar tira a baixa do envio.
    await user.click(checkbox);
    expect(container.querySelector('input[name="chargeId"]')).toBeNull();
    expect(screen.getByRole("button", { name: "Dar baixa" })).toBeDisabled();
  });

  it("entrada sem nome conhecido fica para conferir, desmarcada", async () => {
    const user = userEvent.setup();
    const { container } = renderReconciler();
    await user.upload(
      screen.getByLabelText(/Arquivo do extrato/),
      ofxFile(credit("PIX TRANSF FULANO")),
    );

    expect(await screen.findByText("Conferir")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Dar baixa/ })).not.toBeChecked();
    expect(container.querySelector('input[name="chargeId"]')).toBeNull();
    // A linha para conferir já abre com a escolha da cobrança.
    expect(screen.getByLabelText("Cobrança que esta entrada paga")).toHaveValue(chargeId);
  });

  it("valor diferente não oferece baixa", async () => {
    const user = userEvent.setup();
    renderReconciler();
    await user.upload(
      screen.getByLabelText(/Arquivo do extrato/),
      ofxFile(credit("PIX TRANSF JOAO TESTE", "999.99")),
    );
    expect(await screen.findByText("Sem cobrança")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("avisa quando o arquivo não é OFX", async () => {
    const user = userEvent.setup();
    renderReconciler();
    await user.upload(
      screen.getByLabelText(/Arquivo do extrato/),
      new File(["data;valor"], "extrato.ofx"),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(/não é um extrato OFX/);
  });

  it("no modo visitante lê o extrato mas não dá baixa", async () => {
    const user = userEvent.setup();
    renderReconciler(true);
    await user.upload(
      screen.getByLabelText(/Arquivo do extrato/),
      ofxFile(credit("PIX TRANSF JOAO TESTE")),
    );
    expect(await screen.findByText("Encontrada")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dar baixa" })).toBeDisabled();
    expect(screen.getByText(/modo visitante/)).toBeInTheDocument();
  });
});
