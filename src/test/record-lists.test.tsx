import { fireEvent, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";

vi.mock("@/app/_actions/mvp", () => ({
  correctChargePaymentDate: vi.fn(),
  correctExpensePaymentDate: vi.fn(),
  cancelCharge: vi.fn(),
  cancelDomain: vi.fn(),
  deleteDomain: vi.fn(),
  deleteOperationalRecord: vi.fn(),
  deletePaidFinancialRecord: vi.fn(),
  markChargePaid: vi.fn(),
  markExpensePaid: vi.fn(),
  reactivateDomain: vi.fn(),
  renewDomain: vi.fn(),
  recordChargeDelayReason: vi.fn(),
  stopExpenseRecurrence: vi.fn(),
  updateCharge: vi.fn(),
  updateDomain: vi.fn(),
  updateExpense: vi.fn(),
}));
vi.mock("@/app/cobrancas/reminder-actions", () => ({ recordChargeReminder: vi.fn() }));

vi.mock("@/app/_actions/fiscal-documents", () => ({
  deleteFiscalDocument: vi.fn(),
  downloadFiscalDocument: vi.fn(),
  uploadFiscalDocument: vi.fn(),
}));

import { ChargeRow, chargeListColumns, chargeListLabels } from "@/app/cobrancas/charge-row";
import { ExpenseRow } from "@/app/despesas/expense-row";
import { DomainCard } from "@/app/dominios/domain-card";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { RecordCell, RecordGroup, RecordList, RecordRow } from "@/components/ui/record-row";

vi.mock("@/app/_actions/domain-lookup", () => ({ lookupDomainRegistration: vi.fn() }));

const today = "2026-10-08";
const clientId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const charge = {
  additionalFee: 150,
  additionalFeeIsRevenue: false,
  clientId,
  clientName: "Padaria Pão Dourado",
  companyRevenue: 1500,
  description: "Gestão de tráfego pago",
  dueDate: "2026-10-04",
  entityName: null,
  grossTotal: 3650,
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  mediaBudget: 2000,
  status: "pending",
};

const categoryOptions = [
  { label: "Ferramentas", value: "tools" },
  { label: "Outros", value: "other" },
];

const expense = {
  amount: 249,
  category: "tools",
  categoryLabel: "Ferramentas",
  description: "Ferramenta de automação",
  dueDate: "2026-10-06",
  autoPay: false,
  expenseScope: "company",
  expenseType: "fixed",
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  recurrenceActive: true,
  recurrenceLabel: "Mensal",
  status: "pending",
};

const domain = {
  autoRenew: false,
  clientEntityId: null,
  clientId,
  cost: 40,
  domain: "paodourado.example",
  expiresOn: "2026-10-13",
  id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  notes: "Renovação combinada com o cliente.",
  paymentResponsibility: "Cliente",
  registrar: "registro.br",
};

describe("record list", () => {
  it("mostra os rótulos das colunas e só monta os detalhes ao abrir a linha", () => {
    render(
      <RecordList columns="1fr 6rem 6rem auto 1rem" head={["Registro", "Data", "Valor", "", ""]}>
        <RecordGroup>Resolvidas</RecordGroup>
        <RecordRow
          amount="R$ 10,00"
          amountNote="receita R$ 8,00"
          cells={
            <RecordCell label="Data" note="há 2 dias">
              06/10/2026
            </RecordCell>
          }
          id="registro"
          status={<span>Pendente</span>}
          subtitle="Cliente"
          title="Registro de teste"
          tone="danger"
        >
          <p>Detalhes do registro</p>
        </RecordRow>
      </RecordList>,
    );

    expect(
      screen.getByText("Registro", { selector: ".record-list__head span" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Resolvidas")).toHaveClass("record-list__group");
    const row = document.getElementById("registro")!;
    expect(row).toHaveAttribute("data-tone", "danger");
    expect(row).not.toHaveAttribute("data-open");
    expect(screen.queryByText("Detalhes do registro")).not.toBeInTheDocument();

    const toggle = screen.getByRole("button", { name: "Registro de teste" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(row).toHaveAttribute("data-open", "true");
    expect(screen.getByText("Detalhes do registro")).toBeVisible();
    expect(document.getElementById(toggle.getAttribute("aria-controls")!)).toContainElement(
      screen.getByText("Detalhes do registro"),
    );

    fireEvent.click(toggle);
    expect(screen.queryByText("Detalhes do registro")).not.toBeInTheDocument();
  });

  it("já chega aberta quando um alerta leva até ela e aceita título de nível 3", () => {
    render(
      <RecordRow defaultOpen headingLevel={3} title="Linha em foco">
        <p>Conteúdo</p>
      </RecordRow>,
    );

    expect(screen.getByRole("heading", { level: 3, name: "Linha em foco" })).toBeInTheDocument();
    expect(screen.getByText("Conteúdo")).toBeVisible();
  });

  it("oferece escolha única em pílulas com a opção padrão marcada", () => {
    render(
      <ChoiceChips
        defaultValue="Pix"
        label="Forma de pagamento"
        name="paymentMethod"
        options={[
          { label: "Pix", value: "Pix" },
          { label: "Boleto", value: "Boleto" },
        ]}
      />,
    );

    const group = screen.getByRole("radiogroup", { name: "Forma de pagamento" });
    expect(within(group).getByRole("radio", { name: "Pix" })).toBeChecked();
    fireEvent.click(within(group).getByRole("radio", { name: "Boleto" }));
    expect(within(group).getByRole("radio", { name: "Pix" })).not.toBeChecked();
  });
});

describe("esconder valores", () => {
  it("marca só dinheiro: a data na coluna de valor (Alertas) continua à vista", () => {
    render(
      <>
        <RecordRow amount="10/12/2026" title="Renovar domínio">
          <p>detalhes</p>
        </RecordRow>
        <RecordRow amount="R$ 50,00" amountIsMoney amountNote="receita R$ 40,00" title="Site">
          <p>detalhes</p>
        </RecordRow>
      </>,
    );
    expect(screen.getByText("10/12/2026")).not.toHaveAttribute("data-financial-value");
    expect(screen.getByText("R$ 50,00")).toHaveAttribute("data-financial-value");
    expect(screen.getByText("receita R$ 40,00")).toHaveAttribute("data-financial-value");
  });

  it("cobrança de cortesia não esconde o rótulo, a com valor esconde", () => {
    const { unmount } = render(
      <ChargeRow
        charge={{ ...charge, companyRevenue: 0, grossTotal: 0, mediaBudget: 0 }}
        returnTo="/cobrancas"
        today={today}
      />,
    );
    expect(screen.getByText("Cortesia")).not.toHaveAttribute("data-financial-value");
    unmount();
    render(<ChargeRow charge={charge} returnTo="/cobrancas" today={today} />);
    expect(document.querySelector(".record-row__amount strong")).toHaveAttribute(
      "data-financial-value",
    );
  });
});

describe("charge row", () => {
  it("usa na lista as mesmas colunas que anuncia no cabeçalho", () => {
    expect(chargeListColumns.split(/\s+(?![^(]*\))/)).toHaveLength(chargeListLabels.length);
  });

  it("ciclo de R$ 0 vencido não aparece como dívida nem pede Receber", () => {
    render(
      <ChargeRow
        charge={{ ...charge, companyRevenue: 0, grossTotal: 0, mediaBudget: 0 }}
        returnTo="/cobrancas"
        today={today}
      />,
    );

    expect(screen.queryByText("Vencida")).toBeNull();
    expect(screen.getByText("A confirmar")).toBeInTheDocument();
    expect(screen.queryByText(/^há \d+ dias?$/)).toBeNull();
    expect(document.getElementById(`charge-${charge.id}`)).toHaveAttribute("data-tone", "muted");
    expect(screen.queryByRole("button", { name: /^Receber/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: `Confirmar ciclo sem cobrança: ${charge.description}` }),
    ).toBeInTheDocument();
  });

  it("resume a cobrança vencida e separa a receita da verba de mídia", () => {
    render(<ChargeRow charge={charge} returnTo="/cobrancas" today={today} />);

    expect(screen.getByText("Vencida")).toHaveClass("charge-status--overdue");
    expect(screen.getByText("há 4 dias")).toBeInTheDocument();
    expect(screen.getByText("Padaria Pão Dourado")).toBeInTheDocument();
    expect(screen.getByText(/receita R\$\s1\.500,00/)).toBeInTheDocument();
    expect(document.getElementById(`charge-${charge.id}`)).toHaveAttribute("data-tone", "danger");
  });

  it("cobra pelo WhatsApp com a prévia da mensagem e mostra o último envio", () => {
    render(
      <ChargeRow
        charge={charge}
        returnTo="/cobrancas"
        today={today}
        whatsapp={{
          clientId: charge.clientId,
          imageUrl: null,
          phone: "5561900000000",
          remindedLabel: "em 01/12/2026",
          text: "Olá, Ana! *Valor:* R$ 10,00",
        }}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: `Cobrar no WhatsApp: ${charge.description}`,
    });
    expect(trigger).toHaveAttribute("title", "Lembrete enviado em 01/12/2026");
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Valor:")).toContainHTML("strong");
    expect(within(dialog).getByRole("button", { name: /Abrir no WhatsApp/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Copiar mensagem/ })).toBeInTheDocument();
  });

  it("cobrança sem data fica pendente, sem atraso, e mostra desde quando está aberta", () => {
    render(
      <ChargeRow
        charge={{ ...charge, createdAt: "2026-09-02", dueDate: null }}
        returnTo="/cobrancas"
        today={today}
      />,
    );

    expect(screen.getByText("Sem data")).toBeInTheDocument();
    // Abertura é contexto, não atraso: a nota não usa o vermelho de vencida.
    expect(screen.getByText("desde 02/09/2026")).toHaveClass("record-cell__note--muted");
    expect(screen.getByText("Pendente")).toBeInTheDocument();
    expect(screen.queryByText("Vencida")).toBeNull();
  });

  it("parcela pendente deixa escolher entre excluir só ela ou todas as pendentes", () => {
    render(
      <ChargeRow
        charge={{
          ...charge,
          clientServiceId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          service: { billingType: "single", installmentCount: 4 },
        }}
        returnTo="/cobrancas"
        today={today}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: charge.description }));
    const trigger = screen.getByRole("button", { name: "Excluir" });
    const form = trigger.closest("form")!;
    fireEvent.click(trigger);

    const dialog = within(screen.getByRole("dialog"));
    expect(form.querySelector('input[name="scope"]')).toHaveValue("one");
    fireEvent.click(dialog.getByRole("radio", { name: "Todas as parcelas pendentes" }));
    expect(form.querySelector('input[name="scope"]')).toHaveValue("installments");
    expect(dialog.getByRole("button", { name: "Excluir parcelas pendentes" })).toBeInTheDocument();
  });

  it("confirma a forma de pagamento antes de dar baixa", () => {
    render(<ChargeRow charge={charge} returnTo="/cobrancas?state=pending" today={today} />);

    fireEvent.click(screen.getByRole("button", { name: `Receber ${charge.description}` }));

    const dialog = screen.getByRole("dialog", { name: `Receber ${charge.description}` });
    expect(within(dialog).getByRole("radio", { name: "Pix" })).toBeChecked();
    const form = within(dialog).getByRole("button", { name: "Marcar como paga" }).closest("form")!;
    expect(form.querySelector('input[name="id"]')).toHaveValue(charge.id);
    expect(form.querySelector('input[name="returnTo"]')).toHaveValue("/cobrancas?state=pending");

    fireEvent.click(within(dialog).getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("guarda composição, motivo do atraso e cancelamento nos detalhes", () => {
    render(<ChargeRow charge={charge} returnTo="/cobrancas" today={today} />);

    expect(screen.queryByRole("link", { name: /ver cliente/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: charge.description }));

    expect(screen.getByText("Adicional (repasse)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /ver cliente/i })).toHaveAttribute(
      "href",
      `/clientes/${clientId}`,
    );
    expect(screen.getByRole("button", { name: /cancelar/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Excluir" })).toBeInTheDocument();
  });

  it("na ficha do cliente mostra a empresa e aponta para a lista geral", () => {
    render(
      <ChargeRow
        charge={{ ...charge, dueDate: "2026-10-20", entityName: "Unidade Centro" }}
        context="client"
        defaultOpen
        headingLevel={3}
        returnTo={`/clientes/${clientId}`}
        today={today}
      />,
    );

    expect(screen.getByText("Unidade Centro")).toBeInTheDocument();
    expect(screen.queryByText("Padaria Pão Dourado")).not.toBeInTheDocument();
    expect(screen.getByText("Pendente")).toHaveClass("charge-status--pending");
    expect(screen.getByRole("link", { name: /ver em cobranças/i })).toHaveAttribute(
      "href",
      `/cobrancas?focus=${charge.id}`,
    );
    // Cancelar pede motivo e contexto: fica só na lista de cobranças.
    expect(screen.queryByRole("button", { name: /cancelar/i })).not.toBeInTheDocument();
  });

  it("não oferece baixa para cobrança paga nem cancelada e mostra o motivo", () => {
    const { rerender } = render(
      <ChargeRow
        charge={{ ...charge, paidAt: "2026-10-05", paymentMethod: "Pix", status: "paid" }}
        defaultOpen
        returnTo="/cobrancas"
        today={today}
      />,
    );

    expect(screen.queryByRole("button", { name: /receber/i })).not.toBeInTheDocument();
    expect(screen.getByText("05/10/2026 · Pix")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Excluir paga" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^editar/i })).not.toBeInTheDocument();

    rerender(
      <ChargeRow
        charge={{
          ...charge,
          cancelReason: "Cliente pausou o contrato",
          cancelReasonCode: "client_withdrew",
          grossTotal: 0,
          status: "cancelled",
        }}
        defaultOpen
        returnTo="/cobrancas"
        today={today}
      />,
    );

    expect(screen.getByText("Cancelada")).toHaveClass("charge-status--cancelled");
    expect(screen.getByText("Cliente desistiu:")).toBeInTheDocument();
    expect(screen.getAllByText("Cortesia").length).toBeGreaterThan(0);
  });
});

describe("expense row", () => {
  it("avisa que pagar uma despesa mensal já agenda a próxima", () => {
    render(<ExpenseRow categoryOptions={categoryOptions} expense={expense} today={today} />);

    expect(screen.getByText("Vencida")).toBeInTheDocument();
    expect(screen.getByText("há 2 dias")).toBeInTheDocument();
    expect(screen.getByText("Mensal")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: `Pagar ${expense.description}` }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/próxima ocorrência é criada/i);
    expect(screen.getByRole("button", { name: "Marcar como paga" })).toBeEnabled();
  });

  it("oferece parar a série e excluir nos detalhes da despesa pendente", () => {
    render(
      <ExpenseRow categoryOptions={categoryOptions} defaultOpen expense={expense} today={today} />,
    );

    expect(screen.getByText("Mensal · série ativa")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Parar repetição" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Excluir" })).toBeInTheDocument();
  });

  it("edita a despesa a pagar já preenchida e mostra as observações", () => {
    render(
      <ExpenseRow
        categoryOptions={categoryOptions}
        defaultOpen
        expense={{ ...expense, notes: "Plano anual negociado" }}
        today={today}
      />,
    );

    expect(screen.getByText("Plano anual negociado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: `Editar ${expense.description}` }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByLabelText(/descrição/i)).toHaveValue(expense.description);
    expect(dialog.getByLabelText(/vencimento/i)).toHaveValue("06/10/2026");
    expect(dialog.getByRole("note")).toHaveTextContent(/próxima depois desta/i);
    const form = dialog.getByRole("button", { name: "Salvar alterações" }).closest("form")!;
    expect(form.querySelector('[name="clientId"]')).toBeInTheDocument();
    expect(form.querySelector('input[name="id"]')).toHaveValue(expense.id);
  });

  it("troca pagar por excluir e notas fiscais quando a despesa já foi paga", () => {
    render(
      <ExpenseRow
        categoryOptions={categoryOptions}
        defaultOpen
        expense={{
          ...expense,
          clientName: "Padaria Pão Dourado",
          recurrenceLabel: null,
          paidAt: "2026-10-06",
          recurrenceActive: false,
          status: "paid",
        }}
        today={today}
      />,
    );

    expect(screen.queryByRole("button", { name: /^pagar/i })).not.toBeInTheDocument();
    expect(screen.getByText("Ferramentas · Padaria Pão Dourado")).toBeInTheDocument();
    expect(screen.getByText("Avulsa")).toBeInTheDocument();
    expect(screen.getByText("Não se repete")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Excluir paga" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Parar repetição" })).not.toBeInTheDocument();
    // A data errada do pagamento se corrige aqui, sem excluir e lançar de novo.
    const correction = screen.getByText("Corrigir data do pagamento").closest("details")!;
    expect(within(correction).getByLabelText(/data do pagamento/i)).toHaveValue("06/10/2026");
    expect(correction.querySelector('input[name="returnTo"]')).toHaveValue("/despesas");
  });
});

describe("domain row", () => {
  const renderDomain = (cancelled = false) =>
    render(
      <DomainCard
        cancelled={cancelled}
        clientName="Padaria Pão Dourado"
        clients={[{ id: clientId, name: "Padaria Pão Dourado", status: "active" }]}
        defaultOpen
        domain={domain}
        returnTo="/dominios?state=expiring"
        today={today}
      />,
    );

  it("deixa abrir o site na linha e guarda as demais ações nos detalhes", () => {
    renderDomain();

    expect(
      screen.getByRole("link", { name: /abrir paodourado\.example em nova aba/i }),
    ).toHaveAttribute("href", "https://paodourado.example");
    expect(screen.getByText("Vence em até 7 dias")).toBeInTheDocument();
    expect(screen.getByText("Renovação combinada com o cliente.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /registro\.br/i })).toHaveAttribute(
      "href",
      "https://registro.br",
    );
    for (const name of ["Editar", "Registrar renovação", "Parar de acompanhar", "Excluir"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("abre o formulário de edição no lugar da linha e volta ao cancelar", () => {
    renderDomain();

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(screen.getByRole("heading", { name: `Editar ${domain.domain}` })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /cancelar/i }));
    expect(screen.getByRole("button", { name: domain.domain })).toBeInTheDocument();
  });

  it("permite voltar a acompanhar um domínio cancelado", () => {
    renderDomain(true);

    expect(screen.getByText("Cancelado")).toHaveClass("charge-status--cancelled");
    expect(screen.getByRole("button", { name: "Voltar a acompanhar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Parar de acompanhar" })).not.toBeInTheDocument();
  });

  it("mostra o domínio da empresa sem cliente e quanto falta para vencer", () => {
    render(
      <DomainCard
        cancelled={false}
        clientName={null}
        clients={[]}
        defaultOpen
        domain={{ ...domain, clientId: null }}
        returnTo="/dominios?state=expiring"
        today={today}
      />,
    );

    expect(screen.getByText("Domínio da empresa")).toBeInTheDocument();
    expect(screen.getByText(/^em \d+ dias$/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /ver cliente/i })).not.toBeInTheDocument();
  });
});

describe("expense row: frequência da série", () => {
  it("mostra a frequência anual na coluna e nos detalhes", () => {
    render(
      <ExpenseRow
        categoryOptions={categoryOptions}
        defaultOpen
        expense={{ ...expense, recurrenceLabel: "Anual" }}
        today={today}
      />,
    );
    expect(screen.getByText("Anual · série ativa")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Parar repetição" })).toBeInTheDocument();
  });
});
