import { fireEvent, render, screen, within } from "@testing-library/react";
import type { Route } from "next";
import { vi } from "vitest";

vi.mock("@/app/_actions/mvp", () => ({
  createExpense: vi.fn(),
  markChargePaid: vi.fn(),
  markExpensePaid: vi.fn(),
}));

vi.mock("@/app/alertas/actions", () => ({
  convertAlertToExpense: vi.fn(),
  createManualAlert: vi.fn(),
  deleteManualAlert: vi.fn(),
  resolveManualAlert: vi.fn(),
  snoozeManualAlert: vi.fn(),
  updateManualAlert: vi.fn(),
}));

import { AlertBoard } from "@/app/alertas/alert-board";
import type { AttentionItem } from "@/features/alerts/attention";
import {
  type AlertRecurrence,
  alertBucket,
  alertDeadline,
  googleCalendarUrl,
  nextAlertDate,
  parseAlertRecurrence,
  toAlertRows,
} from "@/features/alerts/board";

const today = "2026-10-08";

const item = (values: Partial<AttentionItem> & Pick<AttentionItem, "date" | "id">) =>
  ({
    href: "/cobrancas" as Route,
    meta: "",
    severity: "warning",
    source: "charge",
    subject: values.id,
    title: values.id,
    ...values,
  }) satisfies AttentionItem;

const items: AttentionItem[] = [
  item({ date: "2026-10-20", id: "charge-later", owner: "Padaria", subject: "Manutenção de site" }),
  item({ date: "2026-10-11", id: "expense-week", source: "expense", subject: "Hospedagem" }),
  item({
    date: "2026-10-04",
    href: "/cobrancas?focus=1" as Route,
    id: "charge-overdue",
    owner: "Loja Verde Folha",
    subject: "Site institucional",
  }),
  item({
    date: "2026-10-07",
    id: "manual-11111111-1111-4111-8111-111111111111",
    notes: "Consolidar os resultados do trimestre.",
    severity: "danger",
    source: "manual",
    subject: "Enviar relatório",
  }),
  item({ date: "2026-10-08", id: "domain-today", source: "domain", subject: "exemplo.com.br" }),
];

describe("alert board rules", () => {
  it("separa atraso, esta semana e mais adiante sem sobreposição", () => {
    expect(alertBucket("2026-10-07", today)).toBe("overdue");
    expect(alertBucket(today, today)).toBe("week");
    expect(alertBucket("2026-10-15", today)).toBe("week");
    expect(alertBucket("2026-10-16", today)).toBe("later");
  });

  it("descreve o prazo em linguagem de calendário", () => {
    expect(alertDeadline("2026-10-07", today)).toEqual({ label: "Há 1 dia", tone: "danger" });
    expect(alertDeadline("2026-09-29", today)).toEqual({ label: "Há 9 dias", tone: "danger" });
    expect(alertDeadline(today, today)).toEqual({ label: "Hoje", tone: "danger" });
    expect(alertDeadline("2026-10-09", today)).toEqual({ label: "Amanhã", tone: "warning" });
    expect(alertDeadline("2026-10-13", today)).toEqual({ label: "Em 5 dias", tone: "warning" });
    expect(alertDeadline("2026-10-29", today)).toEqual({ label: "Em 21 dias", tone: "neutral" });
  });

  it("ordena pelo que resolver primeiro e reconhece o lembrete urgente", () => {
    const rows = toAlertRows(items, today);

    expect(rows.map((row) => row.id)).toEqual([
      "charge-overdue",
      "manual-11111111-1111-4111-8111-111111111111",
      "domain-today",
      "expense-week",
      "charge-later",
    ]);
    expect(rows[1]).toMatchObject({
      bucket: "overdue",
      manualId: "11111111-1111-4111-8111-111111111111",
      urgent: true,
    });
    expect(rows[0]).toMatchObject({
      manualId: undefined,
      owner: "Loja Verde Folha",
      urgent: false,
    });
  });

  it("calcula a próxima ocorrência a partir da data original e nunca no passado", () => {
    const next = (date: string, recurrence: AlertRecurrence, on: string) =>
      nextAlertDate({ anchorOn: date, dueOn: date }, recurrence, on);
    expect(next("2026-10-05", "none", today)).toBeNull();
    expect(next("2026-10-08", "weekly", today)).toBe("2026-10-15");
    expect(next("2026-10-05", "monthly", today)).toBe("2026-11-05");
    expect(next("2026-10-05", "annual", today)).toBe("2027-10-05");
    // Resolvido com atraso: pula as ocorrências que já passaram.
    expect(next("2026-09-01", "weekly", today)).toBe("2026-10-13");
    expect(next("2026-07-31", "monthly", today)).toBe("2026-10-31");
    // "Todo dia 31" continua no dia 31 depois de passar por um mês curto.
    expect(next("2026-01-31", "monthly", "2026-02-10")).toBe("2026-02-28");
    expect(next("2026-01-31", "monthly", "2026-03-01")).toBe("2026-03-31");
  });

  it("segue a âncora da série depois de fevereiro e de um adiamento", () => {
    expect(
      nextAlertDate({ anchorOn: "2026-01-31", dueOn: "2026-02-28" }, "monthly", "2026-02-28"),
    ).toBe("2026-03-31");
    // Adiado do dia 5 para o dia 9: a próxima continua no dia 5.
    expect(
      nextAlertDate({ anchorOn: "2026-10-05", dueOn: "2026-10-09" }, "monthly", "2026-10-09"),
    ).toBe("2026-11-05");
    // Resolvido antes da hora: não repete a data que acabou de ser fechada.
    expect(
      nextAlertDate({ anchorOn: "2026-01-31", dueOn: "2026-02-28" }, "monthly", "2026-02-10"),
    ).toBe("2026-03-31");
    // Série semanal antiga não se esgota.
    expect(
      nextAlertDate({ anchorOn: "2010-01-01", dueOn: "2026-10-02" }, "weekly", "2026-10-08"),
    ).toBe("2026-10-09");
  });

  it("trata repetição desconhecida como lembrete que não se repete", () => {
    expect(parseAlertRecurrence("monthly")).toBe("monthly");
    expect(parseAlertRecurrence("daily")).toBe("none");
    expect(parseAlertRecurrence(undefined)).toBe("none");
  });

  it("monta o evento de dia inteiro do Google Agenda", () => {
    const url = new URL(googleCalendarUrl("Renovar domínio", "Cliente X", "2026-12-31"));

    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("dates")).toBe("20261231/20270101");
    expect(url.searchParams.get("text")).toBe("Renovar domínio");
  });
});

describe("AlertBoard", () => {
  const renderBoard = () =>
    render(<AlertBoard rows={toAlertRows(items, today)} today={today} total={7} />);
  const card = (name: RegExp) => screen.getByRole("button", { name });
  const titles = () =>
    screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

  it("mostra tudo agrupado por prazo, com o total aberto selecionado", () => {
    renderBoard();

    expect(card(/total aberto/i)).toHaveAttribute("aria-pressed", "true");
    expect(card(/total aberto/i)).toHaveTextContent("7");
    expect(card(/atrasados/i)).toHaveTextContent("2");
    expect(card(/esta semana/i)).toHaveTextContent("2");
    expect(card(/próximos/i)).toHaveTextContent("1");
    expect(titles()).toHaveLength(5);
    for (const group of ["Atrasados", "Esta semana", "Mais adiante"]) {
      expect(screen.getByText(group, { selector: ".record-list__group" })).toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: /limpar filtro/i })).not.toBeInTheDocument();
  });

  it("filtra pelo cartão clicado, marca a seleção e limpa com um clique", () => {
    renderBoard();

    fireEvent.click(card(/atrasados/i));

    expect(card(/atrasados/i)).toHaveAttribute("aria-pressed", "true");
    expect(card(/total aberto/i)).toHaveAttribute("aria-pressed", "false");
    expect(titles()).toEqual(["Site institucional", "Enviar relatório"]);
    expect(screen.getByRole("status")).toHaveTextContent("2 de 5 alertas");

    fireEvent.click(screen.getByRole("button", { name: /limpar filtro/i }));
    expect(titles()).toHaveLength(5);
    expect(card(/total aberto/i)).toHaveAttribute("aria-pressed", "true");

    // Clicar de novo no cartão ativo também solta o filtro.
    fireEvent.click(card(/esta semana/i));
    expect(titles()).toEqual(["exemplo.com.br", "Hospedagem"]);
    fireEvent.click(card(/esta semana/i));
    expect(titles()).toHaveLength(5);
  });

  it("combina prazo e tipo e oferece saída quando nada corresponde", () => {
    renderBoard();
    const types = within(screen.getByRole("group", { name: /por tipo/i }));

    fireEvent.click(types.getByRole("button", { name: /cobranças/i }));
    expect(titles()).toEqual(["Site institucional", "Manutenção de site"]);

    fireEvent.click(card(/esta semana/i));
    expect(screen.getByText(/nenhum alerta neste filtro/i)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /limpar filtro/i })[0]!);
    expect(titles()).toHaveLength(5);
  });

  it("leva à origem nos alertas derivados e resolve ou adia os lembretes", () => {
    renderBoard();

    expect(
      screen.getByRole("link", { name: "Abrir cobrança: Site institucional" }),
    ).toHaveAttribute("href", "/cobrancas?focus=1");

    const reminder = screen.getByRole("button", { name: "Enviar relatório" });
    expect(screen.getByRole("button", { name: "Resolver" })).toBeInTheDocument();
    expect(screen.getByText(/urgente · consolidar os resultados/i)).toBeInTheDocument();

    fireEvent.click(reminder);
    expect(reminder).toHaveAttribute("aria-expanded", "true");
    for (const label of ["Adiar para amanhã", "Adiar 7 dias", "Adiar 30 dias"]) {
      const form = screen.getByRole("button", { name: label }).closest("form")!;
      expect(form.querySelector('input[name="id"]')).toHaveValue(
        "11111111-1111-4111-8111-111111111111",
      );
    }
    expect(screen.getByRole("link", { name: /google agenda/i })).toHaveAttribute(
      "target",
      "_blank",
    );
  });

  it("quita cobrança e despesa direto da central, voltando para os alertas", () => {
    const chargeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const expenseId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    render(
      <AlertBoard
        rows={toAlertRows(
          [
            item({
              amount: "1500.00",
              date: "2026-10-04",
              id: `charge-${chargeId}`,
              recordId: chargeId,
              subject: "Site institucional",
            }),
            item({
              amount: 89.9,
              date: "2026-10-09",
              id: `expense-${expenseId}`,
              monthly: true,
              recordId: expenseId,
              source: "expense",
              subject: "Hospedagem",
            }),
          ],
          today,
        )}
        today={today}
        total={2}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Receber Site institucional" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("R$ 1.500,00");
    const chargeForm = within(dialog)
      .getByRole("button", { name: "Marcar como paga" })
      .closest("form")!;
    expect(chargeForm.querySelector('input[name="id"]')).toHaveValue(chargeId);
    expect(chargeForm.querySelector('input[name="returnTo"]')).toHaveValue("/alertas");
    // A data do pagamento vem preenchida com hoje e pode ser corrigida.
    expect(within(dialog).getByLabelText(/data do pagamento/i)).not.toHaveValue("");
    fireEvent.click(within(dialog).getByRole("button", { name: "Voltar" }));

    fireEvent.click(screen.getByRole("button", { name: "Pagar Hospedagem" }));
    const expenseDialog = within(screen.getByRole("dialog"));
    expect(screen.getByRole("dialog")).toHaveTextContent(/próxima ocorrência mensal/i);
    expect(expenseDialog.getByLabelText(/data do pagamento/i)).not.toHaveValue("");
    const expenseForm = expenseDialog
      .getByRole("button", { name: "Marcar como paga" })
      .closest("form")!;
    expect(expenseForm.querySelector('input[name="id"]')).toHaveValue(expenseId);
    expect(expenseForm.querySelector('input[name="returnTo"]')).toHaveValue("/alertas");
    expect(screen.queryByRole("link", { name: /^Abrir cobrança:/ })).not.toBeInTheDocument();
  });

  it("mostra o cliente e a repetição do lembrete e leva à ficha dele", () => {
    const linked = item({
      clientId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      date: "2026-10-12",
      id: "manual-22222222-2222-4222-8222-222222222222",
      owner: "Padaria Pão Dourado",
      recurrence: "monthly",
      source: "manual",
      subject: "Enviar relatório mensal",
    });
    render(<AlertBoard rows={toAlertRows([linked], today)} today={today} total={1} />);

    expect(screen.getByText("Padaria Pão Dourado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enviar relatório mensal" }));

    expect(screen.getByText("Repetição")).toBeInTheDocument();
    expect(screen.getByText("Todo mês")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir cliente" })).toHaveAttribute(
      "href",
      "/clientes/cccccccc-cccc-4ccc-8ccc-cccccccccccc#lembretes",
    );
  });

  it("permite editar e excluir o lembrete, mas não os alertas de outros registros", () => {
    renderBoard();

    fireEvent.click(screen.getByRole("button", { name: "Enviar relatório" }));
    expect(screen.getByRole("button", { name: "Excluir" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(screen.getByLabelText("O que lembrar")).toHaveValue("Enviar relatório");
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Site institucional" }));
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
  });

  it("mantém o cliente arquivado na edição e fecha o formulário quando o lembrete muda", () => {
    const clientId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const board = (subject: string) => (
      <AlertBoard
        rows={toAlertRows(
          [
            item({
              clientId,
              date: today,
              id: "manual-11111111-1111-4111-8111-111111111111",
              owner: "Loja Arquivada",
              source: "manual",
              subject,
            }),
          ],
          today,
        )}
        today={today}
        total={1}
      />
    );
    const { rerender } = render(board("Enviar relatório"));
    fireEvent.click(screen.getByRole("button", { name: "Enviar relatório" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(document.querySelector('input[name="clientId"]')).toHaveValue(clientId);
    expect(screen.getByDisplayValue("Loja Arquivada")).toBeInTheDocument();

    rerender(board("Enviar contrato"));
    expect(screen.queryByLabelText("O que lembrar")).not.toBeInTheDocument();
  });

  it("transforma o lembrete em despesa com o formulário de despesa já preenchido", () => {
    const alertId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    render(
      <AlertBoard
        categoryOptions={[{ label: "Outros", value: "other" }]}
        rows={toAlertRows(
          [
            item({
              date: "2026-12-05",
              id: `manual-${alertId}`,
              notes: "Cartão da empresa",
              recurrence: "monthly",
              source: "manual",
              subject: "Fatura Nubank",
            }),
          ],
          today,
        )}
        today={today}
        total={1}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Fatura Nubank" }));
    fireEvent.click(screen.getByRole("button", { name: "Transformar em despesa" }));

    const form = screen.getByRole("button", { name: "Transformar em despesa" }).closest("form")!;
    expect(form.querySelector('input[name="alertId"]')).toHaveValue(alertId);
    expect(within(form).getByLabelText(/descrição/i)).toHaveValue("Fatura Nubank");
    expect(within(form).getByLabelText(/observações/i)).toHaveValue("Cartão da empresa");
    // Lembrete mensal vira despesa que repete todo mês.
    expect(within(form).getByRole("checkbox", { name: /repetir todo mês/i })).toBeChecked();
  });

  it("avisa que a repetição se perde e não oferece a conversão ao lembrete do assistente", () => {
    render(
      <AlertBoard
        rows={toAlertRows(
          [
            item({
              date: "2026-12-05",
              id: "manual-eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
              recurrence: "weekly",
              source: "manual",
              subject: "Recarga semanal",
            }),
            item({
              chargeLinked: true,
              date: "2026-12-06",
              id: "manual-ffffffff-ffff-4fff-8fff-ffffffffffff",
              source: "manual",
              subject: "Cobrar cliente",
            }),
          ],
          today,
        )}
        today={today}
        total={2}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Recarga semanal" }));
    fireEvent.click(screen.getByRole("button", { name: "Transformar em despesa" }));
    expect(screen.getByRole("note")).toHaveTextContent(/só repete todo mês/i);

    fireEvent.click(screen.getByRole("button", { name: "Cobrar cliente" }));
    expect(
      screen.getAllByRole("button", { name: /transformar em despesa|fechar despesa/i }),
    ).toHaveLength(2);
  });

  it("abre já a linha do alerta citado por ?focus=", () => {
    const rows = toAlertRows(items, today);
    const target = rows.find((row) => row.manualId);
    render(<AlertBoard focusId={target?.id} rows={rows} today={today} total={rows.length} />);

    expect(screen.getByRole("button", { name: target!.subject })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
  });

  it("não oferece repetição nem ficha do cliente onde elas não existem", () => {
    renderBoard();

    fireEvent.click(screen.getByRole("button", { name: "Enviar relatório" }));
    expect(screen.queryByText("Repetição")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir cliente" })).not.toBeInTheDocument();
  });
});
