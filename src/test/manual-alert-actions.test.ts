import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
  const updateQuery = {
    eq: vi.fn(),
    // Resolver pede de volta o lembrete fechado; adiar só espera o resultado.
    maybeSingle: vi.fn(),
    select: vi.fn(),
    then: (resolve: (value: { error: null }) => unknown) => resolve({ error: null }),
  };
  updateQuery.eq.mockImplementation(() => updateQuery);
  updateQuery.select.mockImplementation(() => updateQuery);
  return {
    from: vi.fn(),
    insert: vi.fn(),
    redirect: vi.fn((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    }),
    revalidatePath: vi.fn(),
    rpc: vi.fn(),
    update: vi.fn(() => updateQuery),
    updateQuery,
  };
});

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: vi.fn(async () => ({
    supabase: { from: mocks.from, rpc: mocks.rpc },
    workspaceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    workspaceTimezone: "America/Sao_Paulo",
  })),
}));

import {
  convertAlertToExpense,
  createManualAlert,
  deleteManualAlert,
  resolveManualAlert,
  snoozeManualAlert,
  updateManualAlert,
} from "@/app/alertas/actions";
import { initialActionState } from "@/lib/forms/action-state";

const clientId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

/** Lembrete devolvido pelo banco ao ser fechado. */
function resolved(overrides: Record<string, unknown> = {}) {
  return {
    client_id: null,
    due_on: "2026-10-05",
    notes: "Retornar ao cliente",
    recurrence: "none",
    recurrence_anchor_on: overrides.due_on ?? "2026-10-05",
    severity: "warning",
    title: "Revisar orçamento",
    ...overrides,
  };
}

describe("manual alert actions", () => {
  beforeEach(() => {
    mocks.insert.mockReset().mockResolvedValue({ error: null });
    mocks.rpc
      .mockReset()
      .mockImplementation(async (_name: string, args: Record<string, unknown>) => ({
        data: args.p_next_due_on ? "repeated" : "resolved",
        error: null,
      }));
    mocks.update.mockClear();
    mocks.updateQuery.eq.mockClear();
    mocks.updateQuery.eq.mockImplementation(() => mocks.updateQuery);
    mocks.updateQuery.select.mockClear();
    mocks.updateQuery.maybeSingle.mockReset().mockResolvedValue({ data: resolved(), error: null });
    mocks.from.mockReset().mockReturnValue({
      insert: mocks.insert,
      select: () => mocks.updateQuery,
      update: mocks.update,
    });
  });

  const resolveForm = () => {
    const form = new FormData();
    form.set("id", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    return form;
  };

  it("cria um lembrete somente no workspace da sessão", async () => {
    const form = new FormData();
    form.set("title", "Revisar orçamento");
    form.set("dueOn", "2026-09-01");
    form.set("severity", "warning");
    form.set("notes", "Retornar ao cliente");

    await expect(createManualAlert(form)).rejects.toThrow("REDIRECT:/alertas?status=created");
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        client_id: null,
        recurrence: "none",
        title: "Revisar orçamento",
        workspace_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      }),
    );
  });

  it("grava cliente e repetição quando informados e recusa opções fora do contrato", async () => {
    const form = new FormData();
    form.set("title", "Enviar relatório");
    form.set("dueOn", "2026-09-01");
    form.set("severity", "danger");
    form.set("clientId", clientId);
    form.set("recurrence", "monthly");

    await expect(createManualAlert(form)).rejects.toThrow("REDIRECT:/alertas?status=created");
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ client_id: clientId, recurrence: "monthly", severity: "danger" }),
    );

    mocks.insert.mockClear();
    for (const [field, value] of [
      ["recurrence", "daily"],
      ["clientId", "não-é-uuid"],
    ] as const) {
      const invalid = new FormData();
      invalid.set("title", "Enviar relatório");
      invalid.set("dueOn", "2026-09-01");
      invalid.set("severity", "warning");
      invalid.set(field, value);
      await expect(createManualAlert(invalid)).rejects.toThrow("REDIRECT:/alertas?status=invalid");
    }
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("resolve filtrando identificador, workspace e estado aberto", async () => {
    await expect(resolveManualAlert(resolveForm())).rejects.toThrow(
      "REDIRECT:/alertas?status=resolved",
    );
    expect(mocks.updateQuery.eq).toHaveBeenCalledWith(
      "workspace_id",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    expect(mocks.updateQuery.eq).toHaveBeenCalledWith("state", "open");
    // Lembrete sem repetição só fecha: nenhuma data seguinte vai ao banco.
    expect(mocks.rpc).toHaveBeenCalledWith("resolve_manual_alert", {
      p_alert_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("fecha e agenda a próxima ocorrência na mesma chamada ao banco", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-08T15:00:00.000Z"));
    mocks.updateQuery.maybeSingle.mockResolvedValue({
      data: resolved({ client_id: clientId, due_on: "2026-10-05", recurrence: "monthly" }),
      error: null,
    });

    await expect(resolveManualAlert(resolveForm())).rejects.toThrow(
      "REDIRECT:/alertas?status=repeated",
    );
    vi.useRealTimers();

    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith("resolve_manual_alert", {
      p_alert_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      p_next_due_on: "2026-11-05",
    });
    // A cópia não é mais gravada à parte: ou as duas coisas acontecem, ou nenhuma.
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("não duplica a série quando o lembrete já tinha sido resolvido", async () => {
    // Segundo envio: nenhuma linha aberta casa com o filtro, o banco não devolve nada.
    mocks.updateQuery.maybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(resolveManualAlert(resolveForm())).rejects.toThrow(
      "REDIRECT:/alertas?status=resolved",
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("avisa erro, sem fechar pela metade, quando o banco recusa", async () => {
    mocks.updateQuery.maybeSingle.mockResolvedValue({
      data: resolved({ recurrence: "weekly" }),
      error: null,
    });
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "falhou" } });

    await expect(resolveManualAlert(resolveForm())).rejects.toThrow(
      "REDIRECT:/alertas?status=error",
    );
  });

  it("não chama o banco quando a leitura falha ou o identificador é inválido", async () => {
    mocks.updateQuery.maybeSingle.mockResolvedValue({ data: null, error: { message: "falhou" } });
    await expect(resolveManualAlert(resolveForm())).rejects.toThrow(
      "REDIRECT:/alertas?status=error",
    );

    const invalid = new FormData();
    invalid.set("id", "não-é-uuid");
    await expect(resolveManualAlert(invalid)).rejects.toThrow("REDIRECT:/alertas?status=error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("adia a partir de hoje, no fuso do workspace, e só lembrete aberto", async () => {
    vi.useFakeTimers();
    // 01h em UTC ainda é dia 9 em São Paulo: a data nova tem de sair do fuso do workspace.
    vi.setSystemTime(new Date("2026-10-10T01:00:00.000Z"));
    const form = new FormData();
    form.set("id", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    form.set("days", "7");

    await expect(snoozeManualAlert(form)).rejects.toThrow("REDIRECT:/alertas?status=snoozed");
    vi.useRealTimers();

    expect(mocks.update).toHaveBeenCalledWith({ due_on: "2026-10-16" });
    expect(mocks.updateQuery.eq).toHaveBeenCalledWith("id", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    expect(mocks.updateQuery.eq).toHaveBeenCalledWith(
      "workspace_id",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    expect(mocks.updateQuery.eq).toHaveBeenCalledWith("state", "open");
  });

  it("edita só lembrete aberto do workspace da sessão e aceita repetir a cada 3 meses", async () => {
    const form = new FormData();
    form.set("id", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    form.set("title", "Revisar contrato");
    form.set("dueOn", "2026-12-01");
    form.set("severity", "danger");
    form.set("recurrence", "quarterly");
    form.set("clientId", clientId);

    await expect(updateManualAlert(form)).rejects.toThrow("REDIRECT:/alertas?status=updated");
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        client_id: clientId,
        recurrence: "quarterly",
        title: "Revisar contrato",
      }),
    );
    expect(mocks.updateQuery.eq).toHaveBeenCalledWith(
      "workspace_id",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    expect(mocks.updateQuery.eq).toHaveBeenCalledWith("state", "open");

    mocks.update.mockClear();
    form.set("recurrence", "daily");
    await expect(updateManualAlert(form)).rejects.toThrow("REDIRECT:/alertas?status=invalid");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("não confirma edição, adiamento ou exclusão de lembrete que já não está aberto", async () => {
    mocks.updateQuery.maybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.from.mockReturnValue({
      delete: mocks.update,
      select: () => mocks.updateQuery,
      update: mocks.update,
    });
    const form = resolveForm();
    form.set("title", "Revisar contrato");
    form.set("dueOn", "2026-12-01");
    form.set("severity", "danger");
    form.set("days", "7");

    for (const action of [updateManualAlert, snoozeManualAlert, deleteManualAlert]) {
      await expect(action(form)).rejects.toThrow("REDIRECT:/alertas?status=not-open");
    }
  });

  it("exclui filtrando identificador, workspace e estado aberto", async () => {
    const deleteQuery = {
      eq: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id: "x" }, error: null }),
      select: vi.fn(),
    };
    deleteQuery.select.mockImplementation(() => deleteQuery);
    deleteQuery.eq.mockImplementation(() => deleteQuery);
    mocks.from.mockReturnValue({ delete: vi.fn(() => deleteQuery) });

    await expect(deleteManualAlert(resolveForm())).rejects.toThrow(
      "REDIRECT:/alertas?status=deleted",
    );
    expect(deleteQuery.eq).toHaveBeenCalledWith(
      "workspace_id",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    expect(deleteQuery.eq).toHaveBeenCalledWith("state", "open");

    const invalid = new FormData();
    invalid.set("id", "não-é-uuid");
    await expect(deleteManualAlert(invalid)).rejects.toThrow("REDIRECT:/alertas?status=error");
  });

  const expenseForm = (values: Record<string, string> = {}) => {
    const form = new FormData();
    const fields = {
      alertId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      amount: "250,00",
      category: "other",
      clientId: clientId,
      description: "Fatura Nubank",
      dueDate: "2026-12-05",
      enableRecurrence: "on",
      expenseType: "fixed",
      notes: "",
      status: "pending",
      ...values,
    };
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    return form;
  };

  it("transforma o lembrete em despesa numa única chamada ao banco", async () => {
    mocks.rpc.mockResolvedValue({ data: { status: "converted" }, error: null });

    await expect(convertAlertToExpense(initialActionState, expenseForm())).rejects.toThrow(
      "REDIRECT:/alertas?status=converted",
    );
    expect(mocks.rpc).toHaveBeenCalledWith(
      "convert_manual_alert_to_expense",
      expect.objectContaining({
        p_alert_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        p_amount: 250,
        p_client_id: clientId,
        p_description: "Fatura Nubank",
        p_enable_recurrence: true,
        p_status: "pending",
      }),
    );
  });

  it("recusa a conversão inválida ou com pagamento no futuro sem chamar o banco", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T15:00:00.000Z"));
    const future = await convertAlertToExpense(
      initialActionState,
      expenseForm({ dueDate: "2026-12-20", status: "paid" }),
    );
    vi.useRealTimers();
    expect(future.fieldErrors?.dueDate).toMatch(/data futura/);

    const invalid = await convertAlertToExpense(initialActionState, expenseForm({ amount: "" }));
    expect(invalid.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("explica quando o lembrete não pode mais virar despesa", async () => {
    mocks.rpc.mockResolvedValue({ data: { status: "not_convertible" }, error: null });
    const result = await convertAlertToExpense(initialActionState, expenseForm());
    expect(result.message).toMatch(/acompanha uma cobrança/);

    mocks.rpc.mockResolvedValue({ data: { status: "not_open" }, error: null });
    await expect(convertAlertToExpense(initialActionState, expenseForm())).rejects.toThrow(
      "REDIRECT:/alertas?status=not-open",
    );
  });

  it("repete a cada 3 meses ao resolver", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-08T15:00:00.000Z"));
    mocks.updateQuery.maybeSingle.mockResolvedValue({
      data: resolved({ due_on: "2026-10-05", recurrence: "quarterly" }),
      error: null,
    });
    await expect(resolveManualAlert(resolveForm())).rejects.toThrow(
      "REDIRECT:/alertas?status=repeated",
    );
    vi.useRealTimers();
    expect(mocks.rpc).toHaveBeenCalledWith(
      "resolve_manual_alert",
      expect.objectContaining({ p_next_due_on: "2027-01-05" }),
    );
  });

  it("adiar não desloca a série: a próxima conta da âncora e a leva adiante", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-28T15:00:00.000Z"));
    mocks.updateQuery.maybeSingle.mockResolvedValue({
      data: resolved({
        due_on: "2026-02-28",
        recurrence: "monthly",
        recurrence_anchor_on: "2026-01-31",
      }),
      error: null,
    });
    await expect(resolveManualAlert(resolveForm())).rejects.toThrow(
      "REDIRECT:/alertas?status=repeated",
    );
    vi.useRealTimers();
    expect(mocks.rpc).toHaveBeenCalledWith(
      "resolve_manual_alert",
      expect.objectContaining({ p_next_due_on: "2026-03-31" }),
    );
  });

  it("só recomeça a série quando a data muda ou a repetição é ligada", async () => {
    const edit = async (current: Record<string, unknown>) => {
      mocks.update.mockClear();
      mocks.updateQuery.maybeSingle.mockResolvedValue({ data: resolved(current), error: null });
      const form = resolveForm();
      form.set("title", "Revisar contrato");
      form.set("dueOn", "2026-12-01");
      form.set("severity", "warning");
      form.set("recurrence", "monthly");
      await expect(updateManualAlert(form)).rejects.toThrow("REDIRECT:/alertas?status=updated");
    };
    const restarted = expect.objectContaining({ recurrence_anchor_on: "2026-12-01" });

    await edit({ due_on: "2026-12-01", recurrence: "monthly" });
    expect(mocks.update).toHaveBeenCalledOnce();
    expect(mocks.update).not.toHaveBeenCalledWith(restarted);
    await edit({ due_on: "2026-11-20", recurrence: "monthly" });
    expect(mocks.update).toHaveBeenCalledWith(restarted);
    await edit({ due_on: "2026-12-01", recurrence: "none" });
    expect(mocks.update).toHaveBeenCalledWith(restarted);
  });

  it("recusa prazo de adiamento fora das opções oferecidas", async () => {
    for (const days of ["0", "365", "-1", "abc"]) {
      const form = new FormData();
      form.set("id", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
      form.set("days", days);
      await expect(snoozeManualAlert(form)).rejects.toThrow("REDIRECT:/alertas?status=error");
    }
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
