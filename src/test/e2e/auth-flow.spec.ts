import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";

import { addDays, isoDateInTimeZone } from "@/features/mvp/format";

const authE2eEnabled = process.env.AUTH_E2E_ENABLED === "true";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

type MailpitMessage = { ID: string; To: { Address: string }[] };

async function waitForMagicLink(
  request: APIRequestContext,
  email: string,
  excluded = new Set<string>(),
) {
  let selected: MailpitMessage | undefined;
  await expect
    .poll(
      async () => {
        const response = await request.get(`${mailpitUrl}/api/v1/messages?limit=50`);
        if (!response.ok()) return false;
        const payload = (await response.json()) as { messages: MailpitMessage[] };
        selected = payload.messages.find(
          (message) =>
            message.To.some((recipient) => recipient.Address === email) &&
            !excluded.has(message.ID),
        );
        return Boolean(selected);
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  const response = await request.get(`${mailpitUrl}/api/v1/message/${selected!.ID}`);
  const message = (await response.json()) as { HTML: string };
  const href = message.HTML.match(/href="([^"]*(?:token_hash|code=)[^"]*)"/i)?.[1];
  expect(href).toBeTruthy();
  return { href: href!.replaceAll("&amp;", "&"), messageId: selected!.ID };
}

function dateOffset(days: number) {
  const [year, month, day] = addDays(isoDateInTimeZone("America/Sao_Paulo"), days).split("-");
  return `${day}/${month}/${year}`;
}

async function fillDate(field: Locator, value: string) {
  await field.fill(value);
  await field.press("Escape");
}

async function waitForCaptcha(page: Page) {
  await expect(page.locator('input[name="captchaToken"]')).toHaveValue(/\S+/, {
    timeout: 15_000,
  });
}

async function selectClient(panel: Locator, name: string) {
  await panel.getByRole("combobox", { name: /^Cliente\b/ }).fill(name);
  await panel.getByRole("listbox").getByRole("option").filter({ hasText: name }).click();
}

async function clickMainNav(page: Page, slug: string) {
  await page.locator(`nav[aria-label="Navegação principal"] [data-tour="nav-${slug}"]`).click();
}

async function selectField(panel: Locator, name: string, option: string) {
  const field = panel.locator(`input[name="${name}"]`).locator("..");
  await field.getByRole("combobox").click();
  // A lista do seletor vive num portal no fim da página; só uma fica aberta por vez.
  await field
    .page()
    .getByRole("listbox")
    .getByRole("option", { name: new RegExp(`^${option}\\b`) })
    .click();
}

async function fillMoney(field: Locator, reais: string) {
  // MoneyField interpreta colagem com vírgula decimal (ex.: "500,00" → R$ 500,00).
  const normalized = reais.includes(",") ? reais : `${reais},00`;
  await field.click();
  await field.fill(normalized);
}

/**
 * Dá baixa em uma cobrança pela linha da lista: o botão "Receber" abre a confirmação da
 * forma de pagamento (Pix já vem escolhido) e só então o pagamento é registrado.
 */
async function settleCharge(page: Page, description: string) {
  await page.getByRole("button", { name: `Receber ${description}` }).click();
  const dialog = page.getByRole("dialog", { name: `Receber ${description}` });
  await expect(dialog.getByRole("radio", { name: "Pix" })).toBeChecked();
  await dialog.getByRole("button", { name: "Marcar como paga" }).click();
  await expect(page.getByText(/pagamento registrado/i)).toBeVisible();
}

/** Abre os detalhes de uma linha da lista (cobrança, despesa ou domínio) pelo título. */
async function openRecord(row: Locator, title: string) {
  await row.getByRole("button", { exact: true, name: title }).click();
}

/** Cadastra uma empresa/marca do cliente aberto e confirma o card resultante. */
async function addClientEntity(page: Page, name: string, type: string) {
  const panel = page.locator("details").filter({ hasText: "Nova empresa/marca" });
  await panel.locator(":scope > summary").click();
  await panel.locator('input[name="displayName"]').fill(name);
  await selectField(panel, "entityType", type);
  await panel.getByRole("button", { name: "Criar empresa/marca" }).click();
  await expect(page).toHaveURL(/status=entity-created|status=created|\/clientes\//);
  await expect(page.getByRole("heading", { level: 3, name, exact: true })).toBeVisible();
}

/** A ficha do cliente é dividida em abas; formulários e listas só aparecem na aba deles. */
async function openClientTab(page: Page, name: "Cobranças" | "Serviços") {
  const tab = page.getByRole("tab", { name: new RegExp(`^${name}`) });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
}

/** Depois de criar uma cobrança, a ficha volta para o Resumo, onde ficam as pendentes. */
async function expectSummaryTab(page: Page) {
  await expect(page.getByRole("tab", { name: /^Resumo/ })).toHaveAttribute("aria-selected", "true");
}

async function addService(
  page: Page,
  values: { entity?: string; name: string; own: string; media: string },
) {
  await openClientTab(page, "Serviços");
  const panel = page.locator("#adicionar-servico");
  await panel.locator(":scope > summary").click();
  await panel.getByLabel("Nome exibido no cliente").fill(values.name);
  if (values.entity) await selectField(panel, "clientEntityId", values.entity);
  await fillMoney(panel.getByRole("textbox", { name: "Valor cheio" }), values.own);
  const firstDueDate = panel.getByLabel("Primeiro vencimento", { exact: true });
  await fillDate(firstDueDate, dateOffset(7));
  await panel.getByText("Personalizar preço e agenda", { exact: true }).click();
  await expect(panel.getByRole("textbox", { name: "Verba de mídia" })).toBeVisible();
  await fillDate(panel.getByLabel("Início do serviço", { exact: true }), dateOffset(0));
  await fillMoney(panel.getByRole("textbox", { name: "Verba de mídia" }), values.media);
  await panel.getByRole("button", { name: "Aplicar serviço" }).click();
  await expect(page.getByText("Serviço aplicado e cobrança criada.")).toBeVisible();
  await expectSummaryTab(page);
}

test.describe("authenticated MVP journey", () => {
  test.skip(!authE2eEnabled, "Requer Supabase local e Mailpit iniciados explicitamente.");
  test.describe.configure({ mode: "serial" });

  test("executa o fluxo diário completo da Fate Light", async ({ page, request }) => {
    test.setTimeout(240_000);
    const email = `mvp-${Date.now()}@example.test`;
    const password = "Mvp-Teste-2026!";
    await page.goto("/cadastro");
    await page.getByLabel("Nome ou nome da empresa").fill("Pessoa E2E");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel(/^Senha/).fill(password);
    await page.getByLabel("Confirmar senha").fill(password);
    await waitForCaptcha(page);
    await page.getByRole("button", { name: /^criar conta$/i }).click();
    await expect(page).toHaveURL(/\/onboarding$/, { timeout: 15_000 });
    await page.getByLabel("Nome completo").fill("Pessoa E2E");
    await page.getByLabel("Nome da empresa").fill("Fate Light E2E");
    // Dados fiscais e preferências são opcionais e ficam recolhidos: o cadastro conclui
    // sem abrir nenhum dos dois.
    await expect(page.getByLabel("Razão social")).toBeHidden();
    for (const checkbox of await page.getByRole("checkbox", { name: /li e aceito/i }).all())
      await checkbox.check();
    await page.getByRole("button", { name: /concluir e entrar/i }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.getByRole("button", { name: /pular tutorial/i }).click();

    await page.getByRole("link", { name: "Novo cliente" }).click();
    await page.getByLabel("Nome da empresa ou do cliente", { exact: true }).fill("Cliente MVP");
    await page.getByLabel(/razão social ou nome fantasia/i).fill("Empresa Cliente MVP");
    await page.getByLabel(/e-mail opcional/i).fill("cliente-mvp@example.test");
    await page.getByLabel(/telefone opcional/i).fill("81999999999");
    await page.getByRole("button", { name: "Criar cliente" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Cliente MVP" })).toBeVisible();

    // Empresas/marcas do mesmo cliente (ADR-0020): o vínculo é opcional em todo lançamento.
    // O cadastro delas vive na edição do cliente; a ficha só as usa para recortar e vincular.
    await page.getByRole("link", { name: "Editar cliente" }).click();
    await page.getByRole("tab", { name: /^Empresas e marcas/ }).click();
    await expect(page.getByRole("heading", { name: "Empresas e marcas" })).toBeVisible();
    await addClientEntity(page, "Padaria do Bairro", "Empresa");
    await addClientEntity(page, "Marca Doce", "Marca");
    await page.getByRole("link", { name: "Voltar para o cliente" }).click();
    await expect(
      page.getByRole("heading", { exact: true, level: 1, name: "Cliente MVP" }),
    ).toBeVisible();
    await expect(page.getByRole("navigation", { name: /empresa ou marca/i })).toContainText(
      "Marca Doce",
    );

    await addService(page, {
      entity: "Padaria do Bairro",
      media: "1000",
      name: "Gestão de Google Ads",
      own: "500",
    });
    await addService(page, { media: "0", name: "Landing Page", own: "0" });
    // Cortesia em aberto não é dívida: o histórico recente pede confirmação, não pagamento.
    await expect(
      page
        .getByRole("region", { name: "Histórico recente" })
        .getByRole("listitem")
        .filter({ hasText: "Landing Page" }),
    ).toContainText("A confirmar");
    await openClientTab(page, "Serviços");
    const adsCard = page
      .locator("article")
      .filter({ hasText: "Gestão de Google Ads" })
      .filter({ hasText: "Próximo vencimento" })
      .first();
    const landingCard = page
      .locator("article")
      .filter({ hasText: "Landing Page" })
      .filter({ hasText: "Próximo vencimento" })
      .first();
    await expect(
      adsCard.getByRole("heading", { level: 3, name: "Gestão de Google Ads", exact: true }),
    ).toBeVisible();
    await expect(
      landingCard.getByRole("heading", { level: 3, name: "Landing Page", exact: true }),
    ).toBeVisible();
    const nextDueBeforeManual = await adsCard
      .locator("dt", { hasText: "Próximo vencimento" })
      .locator("..")
      .locator("dd")
      .innerText();
    // O cartão do serviço não tem mais atalho de cobrança: a avulsa nasce no painel próprio.
    await expect(adsCard.getByRole("link", { exact: true, name: "Cobrança" })).toHaveCount(0);
    await openClientTab(page, "Cobranças");
    let chargePanel = page.locator("#nova-cobranca-avulsa");
    await chargePanel.locator("summary").filter({ hasText: "Nova cobrança avulsa" }).click();
    await chargePanel.getByLabel("Descrição").fill("Mensalidade Ads");
    await selectField(chargePanel, "clientEntityId", "Padaria do Bairro");
    await fillDate(chargePanel.getByLabel("Vencimento", { exact: true }), dateOffset(0));
    await fillMoney(chargePanel.getByRole("textbox", { name: "Receita própria" }), "500");
    await chargePanel.locator("summary").filter({ hasText: "Opções avançadas" }).click();
    await fillMoney(chargePanel.getByRole("textbox", { name: "Verba de mídia" }), "1000");
    await chargePanel.getByRole("button", { name: "Criar cobrança avulsa" }).click();
    await expect(page.getByText(/cobrança criada/i)).toBeVisible();
    const paidCharge = page.locator("article").filter({ hasText: "Mensalidade Ads" });
    // A cobrança carrega o contexto da empresa/marca escolhida.
    await expect(paidCharge.first()).toContainText("Padaria do Bairro");
    // Receber fica nas pendentes, no resumo da ficha.
    await expectSummaryTab(page);
    await settleCharge(page, "Mensalidade Ads");
    // Cobrança manual não avança a agenda do serviço.
    await openClientTab(page, "Serviços");
    await expect(
      adsCard.locator("dt", { hasText: "Próximo vencimento" }).locator("..").locator("dd"),
    ).toHaveText(nextDueBeforeManual);

    await openClientTab(page, "Cobranças");
    chargePanel = page.locator("#nova-cobranca-avulsa");
    await chargePanel.locator("summary").filter({ hasText: "Nova cobrança avulsa" }).click();
    await chargePanel.getByLabel("Descrição").fill("Pendência operacional");
    await fillDate(chargePanel.getByLabel("Vencimento", { exact: true }), dateOffset(-1));
    await fillMoney(chargePanel.getByRole("textbox", { name: "Receita própria" }), "100");
    await chargePanel.getByRole("button", { name: "Criar cobrança avulsa" }).click();
    await expect(
      page.locator("article").filter({ hasText: "Pendência operacional" }).first(),
    ).toContainText("Vencida");

    // Pagar em /cobrancas e confirmar a ficha do cliente atualizada.
    await clickMainNav(page, "cobrancas");
    await expect(page).toHaveURL(/\/cobrancas/);
    const overdueOnCharges = page
      .locator("article")
      .filter({ hasText: "Pendência operacional" })
      .first();
    await expect(overdueOnCharges).toContainText("Vencida");
    await settleCharge(page, "Pendência operacional");
    await clickMainNav(page, "clientes");
    await page.getByRole("link", { name: "Cliente MVP", exact: true }).click();
    // Paga, ela sai das pendentes e passa a constar no histórico de cobranças da ficha.
    await expect(
      page.locator("#cobrancas-pendentes article").filter({ hasText: "Pendência operacional" }),
    ).toHaveCount(0);
    await openClientTab(page, "Cobranças");
    const history = page.locator("#historico-cobrancas");
    await expect(
      history.locator("article").filter({ hasText: "Pendência operacional" }),
    ).toContainText("Paga");
    await history.getByRole("button", { name: /^Pendentes/ }).click();
    await expect(
      history.locator("article").filter({ hasText: "Pendência operacional" }),
    ).toHaveCount(0);
    await history.getByRole("button", { name: /^Todas/ }).click();

    // Criar, pagar e excluir cobrança paga — Dashboard deixa de somar.
    chargePanel = page.locator("#nova-cobranca-avulsa");
    await chargePanel.locator("summary").filter({ hasText: "Nova cobrança avulsa" }).click();
    await chargePanel.getByLabel("Descrição").fill("Correção temporária");
    await fillDate(chargePanel.getByLabel("Vencimento", { exact: true }), dateOffset(0));
    await fillMoney(chargePanel.getByRole("textbox", { name: "Receita própria" }), "80");
    await chargePanel.getByRole("button", { name: "Criar cobrança avulsa" }).click();
    await expectSummaryTab(page);
    await expect(
      page.locator("#cobrancas-pendentes article").filter({ hasText: "Correção temporária" }),
    ).toBeVisible();
    await settleCharge(page, "Correção temporária");
    await clickMainNav(page, "dashboard");
    await page.getByRole("link", { name: "Todo o período" }).click();
    await expect(page.getByRole("link", { name: /Receita própria recebida/ })).toContainText(
      /R\$\s*680,00/,
    );
    await clickMainNav(page, "clientes");
    await page.getByRole("link", { name: "Cliente MVP", exact: true }).click();
    // A exclusão paga acontece em /cobrancas.
    await clickMainNav(page, "cobrancas");
    const paidOnCharges = page
      .locator("article")
      .filter({ hasText: "Correção temporária" })
      .first();
    // Excluir fica nos detalhes da linha, não na barra: abre a linha primeiro.
    await openRecord(paidOnCharges, "Correção temporária");
    await paidOnCharges.getByRole("button", { name: "Excluir paga" }).click();
    await expect(page.getByRole("button", { name: "Excluir cobrança paga" })).toBeEnabled({
      timeout: 6_000,
    });
    await page.getByRole("button", { name: "Excluir cobrança paga" }).click();
    await expect(page.getByText(/excluíd/i)).toBeVisible({ timeout: 15_000 });
    await clickMainNav(page, "dashboard");
    await page.getByRole("link", { name: "Todo o período" }).click();
    await expect(page.getByRole("link", { name: /Receita própria recebida/ })).toContainText(
      /R\$\s*600,00/,
    );

    await clickMainNav(page, "despesas");
    // O formulário abre pelo botão do topo, já aberto.
    await page.getByRole("link", { name: "Nova despesa" }).click();
    const expensePanel = page.locator("details#nova-despesa");
    await expect(expensePanel).toHaveAttribute("open", "");
    await expensePanel.getByLabel("Descrição").fill("Ferramenta mensal");
    await selectClient(expensePanel, "Cliente MVP");
    await selectField(expensePanel, "clientEntityId", "Marca Doce");
    await fillMoney(expensePanel.getByRole("textbox", { name: "Valor" }), "200");
    await fillDate(expensePanel.getByLabel("Vencimento ou data", { exact: true }), dateOffset(0));
    await selectField(expensePanel, "expenseType", "Fixa");
    await expensePanel.getByLabel(/Repetir esta despesa/i).check();
    await selectField(expensePanel, "status", "Paga");
    await expensePanel.getByRole("button", { name: "Criar despesa" }).click();
    await expect(page).toHaveURL(/\/despesas/);
    const paidMonthly = page
      .locator("article")
      .filter({ hasText: "Ferramenta mensal" })
      .filter({ has: page.locator(".charge-status--paid") });
    const pendingMonthly = page
      .locator("article")
      .filter({ hasText: "Ferramenta mensal" })
      .filter({ has: page.getByRole("button", { name: "Pagar Ferramenta mensal" }) });
    await expect(paidMonthly).toBeVisible();
    // A próxima ocorrência nasce sozinha, no mês seguinte: fora do recorte em que a lista abre.
    await expect(pendingMonthly).toHaveCount(0);
    await page.getByRole("link", { exact: true, name: "Tudo" }).click();
    await expect(page).toHaveURL(/period=all/);
    await expect(pendingMonthly).toBeVisible();
    await openRecord(pendingMonthly, "Ferramenta mensal");
    await pendingMonthly.getByRole("button", { name: "Parar repetição" }).click();
    await page.getByRole("button", { name: "Parar recorrência" }).click();
    await expect(page.getByText(/recorrência encerrada/i)).toBeVisible();

    await clickMainNav(page, "dominios");
    await page.getByRole("link", { name: "Novo domínio" }).click();
    const domainPanel = page.locator("details#novo-dominio");
    await expect(domainPanel).toHaveAttribute("open", "");
    await selectClient(domainPanel, "Cliente MVP");
    await domainPanel.getByLabel("Domínio").fill("cliente-mvp.example");
    await fillDate(domainPanel.getByLabel("Data de expiração", { exact: true }), dateOffset(7));
    await selectField(domainPanel, "clientEntityId", "Padaria do Bairro");
    await domainPanel.getByRole("button", { name: "Criar domínio" }).click();
    await expect(page.getByText("Vence em até 7 dias")).toBeVisible();
    await expect(
      page.locator("article").filter({ hasText: "cliente-mvp.example" }).first(),
    ).toContainText("Padaria do Bairro");

    await clickMainNav(page, "dashboard");
    await page.getByRole("link", { name: "Todo o período" }).click();
    await expect(page).toHaveURL(/\/dashboard\?period=all$/);
    await expect(page.getByRole("link", { name: /Receita própria recebida/ })).toContainText(
      /R\$\s*600,00/,
    );
    // Verba de mídia fica fora do resultado, numa nota própria sob a tendência mensal.
    await expect(page.getByText(/Verba de mídia e repasses do período/)).toContainText(
      /R\$\s*2\.000,00/,
    );
    await expect(page.getByRole("link", { name: /Despesas pagas/ })).toContainText(/R\$\s*200,00/);
    await expect(page.getByRole("link", { name: /Resultado gerencial/ })).toContainText(
      /R\$\s*400,00/,
    );
    // Uma agenda única de atenção e a tendência mensal substituem as listas por tipo (v0.48.0).
    const agenda = page.getByRole("region", { name: /alertas? abertos?|Nenhuma urgência agora/ });
    await expect(agenda).toBeVisible();
    // A pendência vencida já foi quitada: não volta a aparecer como atraso.
    await expect(agenda).not.toContainText("Pendência operacional");
    await expect(page.getByRole("heading", { name: "Últimos 6 meses" })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await page.getByRole("link", { name: "Abrir central de alertas" }).click();
    // Pendência operacional já foi quitada; alerta de atraso não deve ser o foco.
    await expect(page.getByRole("heading", { level: 1, name: "Alertas" })).toBeVisible();
    await page.getByRole("link", { name: "Novo alerta" }).click();
    const alertPanel = page.locator("details#criar-alerta");
    await expect(alertPanel).toHaveAttribute("open", "");
    await alertPanel.getByLabel("O que lembrar").fill("Ligar para o cliente");
    await alertPanel.getByRole("button", { name: "Amanhã" }).click();
    // Cliente e repetição são opcionais e ficam recolhidos.
    await alertPanel.locator("summary").filter({ hasText: "Personalizar lembrete" }).click();
    await selectClient(alertPanel, "Cliente MVP");
    await selectField(alertPanel, "recurrence", "Todo mês");
    await alertPanel.getByRole("button", { exact: true, name: "Criar alerta" }).click();
    await expect(page.getByText(/alerta criado/i)).toBeVisible();
    // Os cartões do topo filtram a lista e mostram qual está ativo.
    // Os grupos recolhíveis da lista também levam o nome do prazo: o filtro é o cartão.
    const filter = (name: RegExp) =>
      page.locator(".alert-filter").and(page.getByRole("button", { name }));
    const weekFilter = filter(/^Esta semana/);
    await weekFilter.click();
    await expect(weekFilter).toHaveAttribute("aria-pressed", "true");
    const reminder = page.locator("article").filter({ hasText: "Ligar para o cliente" });
    await expect(reminder).toBeVisible();
    await expect(reminder).toContainText("Cliente MVP");
    await filter(/^Atrasados/).click();
    await expect(reminder).toHaveCount(0);
    await page.getByRole("button", { name: "Limpar filtro" }).first().click();
    await expect(page.getByRole("button", { name: /^Total aberto/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await reminder.getByRole("button", { name: "Resolver" }).click();
    await expect(page.getByText(/o próximo já está agendado/i)).toBeVisible();
    // A série continua: a ocorrência do mês seguinte nasce sozinha, com o mesmo cliente.
    await expect(reminder).toHaveCount(1);
    await expect(reminder).toContainText("Cliente MVP");
    await expect(reminder).toContainText(/Em \d+ dias/);

    // Vírgula e parênteses são sintaxe no filtro do PostgREST: a busca não pode quebrar a lista.
    await page.goto("/clientes?q=" + encodeURIComponent("Cliente, (61)"));
    await expect(page.getByRole("heading", { level: 1, name: "Clientes" })).toBeVisible();
    await expect(page.getByText(/não foi possível carregar/i)).toHaveCount(0);
    // Página além do fim volta para a primeira, em vez de mostrar erro.
    await page.goto("/cobrancas?state=paid&page=99");
    await expect(page).toHaveURL(/\/cobrancas\?state=paid$/);
    await expect(page.getByText(/não foi possível carregar/i)).toHaveCount(0);

    await page.getByRole("button", { name: "Abrir menu do perfil" }).click();
    await page.getByRole("link", { name: "Perfil e sistema" }).click();
    await page.getByRole("link", { name: "Histórico" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Histórico" })).toBeVisible();
    await expect(page.getByText(/pagamento|cobrança/i).first()).toBeVisible();

    await page.getByRole("link", { name: "Importar dados" }).click();
    const importedClient = "Cliente Importado " + Date.now();
    const csv = [
      "Tipo,Cliente,Empresa,Email,Telefone,Site,Status",
      [
        "cliente",
        importedClient,
        "Empresa Importada",
        "importado@example.test",
        "",
        "importado.example",
        "ativo",
      ].join(","),
    ].join("\r\n");
    await page.locator('input[type="file"]').setInputFiles({
      buffer: Buffer.from(csv, "utf8"),
      mimeType: "text/csv",
      name: "clientes-e2e.csv",
    });
    await page.getByRole("button", { name: "Gerar prévia" }).click();
    await expect(
      page.getByText("Planilha validada. Revise o resumo antes de confirmar."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Confirmar 1 registro" }).click();
    await expect(page.getByText("Importação concluída com sucesso.")).toBeVisible();
    await clickMainNav(page, "clientes");
    // A busca nasce somente leitura (contra gerenciadores de senha) e libera no primeiro clique.
    const clientSearch = page.getByRole("searchbox", { exact: true, name: "Buscar cliente" });
    await clientSearch.click();
    await clientSearch.fill(importedClient);
    await page.getByRole("button", { name: "Filtrar" }).click();
    await expect(page.getByRole("link", { name: importedClient, exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Abrir menu do perfil" }).click();
    await page.getByRole("button", { name: "Sair" }).click();
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await waitForCaptcha(page);
    await page.getByRole("button", { name: /^entrar$/i }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.getByRole("button", { name: "Abrir menu do perfil" }).click();
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page.getByRole("link", { name: /entrar com magic link/i })).toHaveCount(0);
    await page.goto("/login?method=magic-link");
    await expect(page.getByLabel("Senha", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /receber link de acesso/i })).toHaveCount(0);

    await page.getByRole("link", { name: "Esqueci minha senha" }).click();
    await expect(page).toHaveURL(/\/esqueci-senha$/);
    await page.getByLabel("E-mail").fill(email);
    await waitForCaptcha(page);
    await page.getByRole("button", { name: "Enviar link de recuperação" }).click();
    await expect(page).toHaveURL(/\/esqueci-senha\?status=sent$/, { timeout: 15_000 });
    await expect(page.getByText(/enviaremos um link seguro/i)).toBeVisible();
    const recovery = await waitForMagicLink(request, email);
    await page.goto(recovery.href);
    await expect(page).toHaveURL(/\/redefinir-senha/);
    const newPassword = "Mvp-Nova-Senha-2026!";
    await page.getByLabel("Nova senha", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirmar nova senha").fill(newPassword);
    await page.getByRole("button", { name: "Atualizar senha" }).click();
    await expect(page).toHaveURL(/\/login\?status=password-updated/);
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(newPassword);
    await waitForCaptcha(page);
    await page.getByRole("button", { name: /^entrar$/i }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    for (const route of [
      "/dashboard",
      "/clientes",
      "/servicos",
      "/cobrancas",
      "/despesas",
      "/dominios",
      "/alertas",
      "/historico",
      "/importar",
      "/perfil",
      "/configuracoes/empresa",
    ]) {
      await page.goto(route);
      const critical = (await new AxeBuilder({ page }).analyze()).violations.filter(
        ({ impact }) => impact === "critical",
      );
      expect(critical, "Violações críticas de acessibilidade em " + route).toEqual([]);
    }

    for (const width of [360, 390, 768, 1280]) {
      await page.setViewportSize({ height: 900, width });
      for (const route of [
        "/dashboard",
        "/cobrancas",
        "/despesas",
        "/dominios",
        "/alertas",
        "/importar",
        "/perfil",
      ]) {
        await page.goto(route);
        await expect
          .poll(() =>
            page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          )
          .toBe(true);
      }
    }
  });
});
