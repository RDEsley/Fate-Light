import { readFileSync } from "node:fs";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const notice = "Faça cadastro ou login para usar o sistema.";

// O modo visitante não usa sessão nem banco: roda com os mesmos placeholders das páginas
// públicas, sem depender da pilha do Supabase.
test.describe("modo visitante", () => {
  // Em modo dev cada rota compila na primeira visita: o padrão de 30 s fica curto no CI.
  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async ({ page }) => {
    // O tutorial abriria por cima do painel na primeira visita.
    await page.addInitScript(() => window.localStorage.setItem("fate-light:tour-complete", "yes"));
    await page.goto("/login");
    await page.getByRole("button", { name: "Explorar como visitante" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
  });

  test("mostra o sistema com dados fictícios e avisa que nada pode ser alterado", async ({
    page,
  }) => {
    await expect(page.getByRole("heading", { level: 1, name: "Olá, Visitante!" })).toBeVisible();
    const banner = page.getByRole("complementary", { name: "Modo visitante" });
    await expect(banner).toContainText("Os dados são fictícios e nada pode ser alterado.");
    await expect(banner.getByRole("link", { name: "Criar conta" })).toHaveAttribute(
      "href",
      "/cadastro",
    );
    const critical = (await new AxeBuilder({ page }).analyze()).violations.filter(
      ({ impact }) => impact === "critical",
    );
    expect(critical).toEqual([]);

    for (const [route, sample] of [
      ["/clientes", "Padaria Pão Dourado"],
      ["/servicos", "Gestão de redes sociais"],
      ["/despesas", "Hospedagem dos sites"],
      ["/dominios", "paodourado.example"],
      ["/relatorios", "Padaria Pão Dourado"],
      ["/alertas", "Enviar relatório trimestral"],
      ["/historico", "Cliente criado: Loja Verde Folha"],
      ["/perfil", "visitante@example.com"],
      ["/configuracoes/empresa", "Zona de risco"],
    ] as const) {
      await page.goto(route);
      // `#conteudo` é a área da página: o sino guarda títulos parecidos, mas fechados.
      await expect(page.locator("#conteudo").getByText(sample).first()).toBeVisible();
      await expect(page.getByRole("complementary", { name: "Modo visitante" })).toBeVisible();
    }
  });

  test("o histórico filtra por tipo e leva ao registro de cada acontecimento", async ({ page }) => {
    await page.goto("/historico");
    await page
      .getByRole("navigation", { name: "Tipo de atividade" })
      .getByRole("link", { name: "Cobranças" })
      .click();
    await expect(page).toHaveURL(/type=charge/);
    await expect(page.getByText("Cliente criado: Loja Verde Folha")).toHaveCount(0);
    await page.getByRole("link", { name: /Cobrança avulsa criada/ }).click();
    await expect(page).toHaveURL(/\/cobrancas\?focus=/);
    await expect(
      page.locator("#conteudo").getByText("Banner para campanha de inverno").first(),
    ).toBeVisible();
  });

  test("o perfil mostra uma seção por vez e aceita link direto", async ({ page }) => {
    await page.goto("/perfil");
    await expect(page.getByRole("heading", { name: "Dados do perfil" })).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "Configurações" });
    for (const [tab, title] of [
      ["Segurança", "Alterar senha"],
      ["Suporte", "Suporte Fate Eight"],
      ["Privacidade", "Privacidade"],
    ] as const) {
      await tabs.getByRole("link", { name: new RegExp(tab) }).click();
      await expect(page.getByRole("heading", { exact: true, name: title })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Dados do perfil" })).toBeHidden();
      const critical = (await new AxeBuilder({ page }).analyze()).violations.filter(
        ({ impact }) => impact === "critical",
      );
      expect(critical).toEqual([]);
    }
    await page.goto("/alertas");
    await page.locator('#conteudo a[href="/perfil#alertas"]').first().click();
    await expect(page.getByRole("heading", { name: /Antecedência dos alertas/ })).toBeVisible();
  });

  test("os formulários de Relatórios abrem pelos botões do topo, um de cada vez", async ({
    page,
  }) => {
    await page.goto("/relatorios");
    const creator = page.locator("details#novo-relatorio");
    const importer = page.locator("details#importar-relatorio");
    await expect(creator).toHaveCount(0);
    await expect(importer).toHaveCount(0);
    await page.getByRole("link", { name: "Relatório do mês" }).click();
    await expect(creator).toHaveAttribute("open", "");
    await page.getByRole("link", { exact: true, name: "Importar" }).click();
    await expect(importer).toHaveAttribute("open", "");
    await expect(creator).toHaveCount(0);
  });

  test("o relatório do mês só oferece meses com números e a lista fica por cima da página", async ({
    page,
  }) => {
    await page.goto("/relatorios?cliente=00000002-0000-4000-8000-000000000001#novo-relatorio");
    const months = page.getByRole("group", { name: "Mês" });
    // A padaria fictícia tem seis meses importados; os outros do ano nem viram botão.
    await expect(months.getByRole("button", { name: /de \d{4}, / })).toHaveCount(6);
    await expect(months.locator("[aria-pressed='true']")).toHaveCount(1);
    await expect(
      page.locator("#novo-relatorio").getByRole("link", { name: "Abrir relatório" }),
    ).toBeVisible();

    // Regressão: a lista de clientes ficava atrás da busca da lista de relatórios.
    await page.locator("#novo-relatorio [role=combobox]").click();
    const popover = page.locator("#novo-relatorio .client-combobox__popover");
    await expect(popover).toBeVisible();
    await page.waitForTimeout(300);
    const box = await popover.boundingBox();
    if (!box) throw new Error("A lista de clientes não apareceu.");
    const onTop = await page.evaluate(
      ({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest(".client-combobox__popover")),
      { x: box.x + box.width / 2, y: box.y + box.height - 12 },
    );
    expect(onTop).toBe(true);
  });

  for (const width of [360, 1280]) {
    test(`organiza o dinheiro da sugestão à confirmação em ${width} px`, async ({ page }) => {
      await page.setViewportSize({ height: 800, width });
      await page.goto("/financeiro");
      await expect(page.getByRole("heading", { name: "Disponível para decidir" })).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

      await page.getByText("Como chegamos aqui").click();
      await expect(page.getByText("De clientes: anúncios e repasses")).toBeVisible();

      await page.getByRole("link", { name: "Organizar meu dinheiro" }).first().click();
      await page.getByRole("button", { name: "Ver sugestão" }).click();
      await expect(page.getByRole("heading", { name: "Nossa sugestão" })).toBeVisible();
      if (width < 1024) await page.getByRole("button", { name: "Ajustar" }).click();

      const bills = page.getByLabel("Valor para Contas e dívidas", { exact: true });
      const before = await bills.inputValue();
      await page.getByLabel("Percentual para Investimentos").fill("5");
      await expect(page.getByRole("button", { name: "Travar Investimentos" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(page.getByText("Tudo distribuído")).toBeVisible();
      // As contas são as últimas a ceder no rearranjo.
      await expect(bills).toHaveValue(before);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

      await page.getByRole("button", { name: "Conferir" }).click();
      await expect(page.getByRole("heading", { name: "Confira antes de separar" })).toBeFocused();
      await page.getByRole("button", { name: "Confirmar separação" }).click();
      await expect(page.getByText(notice)).toBeVisible();
    });
  }

  test("o simulador mostra a divisão sem gravar", async ({ page }) => {
    await page.goto("/financeiro");
    await page.getByText("Simulador", { exact: true }).click();
    const panel = page.locator("#simulador");
    await panel.getByLabel("E se eu receber…").pressSequentially("500000");
    await expect(panel.getByText("Reserva de segurança").first()).toBeVisible();
    await panel.getByLabel("E se eu guardar por mês…").pressSequentially("100000");
    await expect(panel.getByText(/meses/).first()).toBeVisible();
  });

  test("os atalhos de novo registro do painel chegam com o formulário aberto", async ({ page }) => {
    for (const [label, panel] of [
      ["Nova cobrança", "#nova-cobranca"],
      ["Nova despesa", "#nova-despesa"],
      ["Acompanhar domínio", "#novo-dominio"],
    ] as const) {
      await page.goto("/dashboard");
      await page.getByRole("link", { name: label }).click();
      await expect(page.locator(panel)).toHaveAttribute("open", "");
    }
  });

  test("o cartão de receita recebida abre Cobranças no mesmo período", async ({ page }) => {
    await page.getByRole("link", { name: /Receita própria recebida/ }).click();
    await expect(page).toHaveURL(
      /\/cobrancas\?state=paid&from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}/,
    );
    await expect(page.getByRole("button", { name: /Período/ })).toContainText(" a ");
    await expect(page.getByRole("link", { name: "Limpar período" })).toBeVisible();
    // Os dados fictícios têm pagamentos de meses atrás: o recorte do mês mostra menos linhas.
    const rows = page.locator("#conteudo .record-row");
    const inPeriod = await rows.count();
    await page.getByRole("link", { name: "Limpar período" }).click();
    await expect(page).toHaveURL(/\/cobrancas\?state=paid$/);
    await expect.poll(() => rows.count()).toBeGreaterThan(inPeriod);
  });

  test("o painel projeta entradas e saídas dos próximos três meses", async ({ page }) => {
    const forecast = page.getByRole("region", { name: "Previsão de caixa" });
    await expect(forecast.locator(".cash-forecast__month")).toHaveCount(3);
    await expect(forecast.getByText(/\(restante do mês\)/)).toBeVisible();
    // Os serviços fictícios ativos geram ciclos que ainda não são cobranças.
    await expect(forecast.getByText(/Ainda não lançado/).first()).toBeVisible();
  });

  test("exporta em CSV as cobranças que a tela mostra, com o mesmo período", async ({ page }) => {
    await page.getByRole("link", { name: /Receita própria recebida/ }).click();
    await expect(page).toHaveURL(/\/cobrancas\?state=paid&from=/);
    const rows = page.locator("#conteudo .record-row");
    await expect(rows.first()).toBeVisible();
    const shown = await rows.count();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar" }).click();
    await page.getByRole("menuitem", { name: /CSV \(\.csv\)/ }).click();
    const download = await downloadPromise;
    expect(download.url()).toMatch(/\/cobrancas\/exportar\.csv\?state=paid&from=/);
    expect(download.suggestedFilename()).toMatch(/^cobrancas-\d{4}-\d{2}-\d{2}\.csv$/);

    const content = readFileSync(await download.path(), "utf8");
    const lines = content.split("\r\n");
    expect(lines[0]).toMatch(/^\uFEFF"Vencimento";"Situação";"Cliente";"Empresa";"Descrição"/);
    expect(lines).toHaveLength(shown + 1);
    expect(lines.slice(1).every((line) => line.includes('"Paga"'))).toBe(true);
  });

  test("abre Cobranças e Despesas no mês atual e mostra tudo num clique", async ({ page }) => {
    for (const list of ["cobrancas", "despesas"]) {
      await page.goto(`/${list}`);
      const periods = page.getByRole("navigation", { name: "Filtrar por período" });
      await expect(periods.getByRole("link", { name: "Este mês" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(page.getByText(/^(Recebido|Pago) no mês$/)).toBeVisible();
      await periods.getByRole("link", { name: "Tudo" }).click();
      await expect(page).toHaveURL(new RegExp(`/${list}\\?period=all$`));
      await expect(page.getByText(/^(Recebido|Pago)$/)).toBeVisible();
      // O período acompanha a troca de situação, e o total do topo também.
      await periods.getByRole("link", { name: "Este mês" }).click();
      await expect(page).toHaveURL(new RegExp(`/${list}$`));
      await page.getByRole("link", { exact: true, name: "Pagas" }).click();
      await expect(page).toHaveURL(new RegExp(`/${list}\\?(?=.*state=paid).*period=month`));
    }
  });

  test("a busca do topo acha registros de vários assuntos", async ({ page }) => {
    await page.keyboard.press("/");
    await page.keyboard.type("padaria");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/busca\?q=padaria$/);
    for (const group of ["Clientes", "Cobranças", "Domínios"]) {
      await expect(page.getByRole("region", { name: group })).toBeVisible();
    }
    await page.getByRole("link", { name: "Ver todos em Cobranças" }).click();
    await expect(page).toHaveURL(/\/cobrancas\?q=padaria$/);
    await page.goto("/busca?q=zzzz");
    await expect(page.getByText("Nada encontrado para “zzzz”")).toBeVisible();
  });

  test("exporta as despesas em CSV a partir da lista", async ({ page }) => {
    await page.goto("/despesas?state=pending");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar" }).click();
    await page.getByRole("menuitem", { name: /CSV \(\.csv\)/ }).click();
    const download = await downloadPromise;
    expect(download.url()).toMatch(/\/despesas\/exportar\.csv\?state=pending$/);

    const lines = readFileSync(await download.path(), "utf8").split("\r\n");
    expect(lines[0]).toMatch(/^\uFEFF"Vencimento";"Situação";"Descrição";"Categoria";"Valor"/);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.slice(1).some((line) => line.includes('"Paga"'))).toBe(false);
  });

  test("exporta as cobranças em planilha do Excel com os filtros da tela", async ({ page }) => {
    await page.goto("/cobrancas?state=pending");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar" }).click();
    await page.getByRole("menuitem", { name: /Planilha do Excel/ }).click();
    const download = await downloadPromise;
    expect(download.url()).toMatch(/\/cobrancas\/exportar\.xlsx\?state=pending$/);
    expect(download.suggestedFilename()).toMatch(/^cobrancas-\d{4}-\d{2}-\d{2}\.xlsx$/);
    // Assinatura do ZIP: o arquivo é uma planilha de verdade, não um CSV renomeado.
    expect(
      readFileSync(await download.path())
        .subarray(0, 2)
        .toString(),
    ).toBe("PK");
  });

  test("exporta o extrato com o período e o tipo escolhidos", async ({ page }) => {
    await page.goto("/extrato?period=90d&type=in");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar" }).click();
    await page.getByRole("menuitem", { name: /CSV/ }).click();
    const download = await downloadPromise;
    expect(download.url()).toMatch(/\/extrato\/exportar\.csv\?period=90d&type=in$/);
    const lines = readFileSync(await download.path(), "utf8").split("\r\n");
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.slice(1).every((line) => line.includes('"Entrada"'))).toBe(true);
  });

  test("abre o recibo de uma cobrança paga, sem violação de acessibilidade", async ({ page }) => {
    await page.goto("/cobrancas?state=paid");
    await page.locator(".record-row button[aria-expanded]").first().click();
    await page.getByRole("link", { name: "Recibo" }).click();
    await expect(page).toHaveURL(/\/cobrancas\/[0-9a-f-]{36}\/recibo$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Recibo de pagamento" }),
    ).toBeVisible();
    await expect(page.getByText("não substitui a nota fiscal")).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test("lista sem resultado explica o motivo e limpa os filtros", async ({ page }) => {
    await page.goto("/cobrancas?from=2020-01-01&to=2020-01-31");
    await expect(page.getByText("Nenhuma cobrança com esses filtros")).toBeVisible();
    await page.getByRole("link", { name: "Limpar filtros" }).click();
    await expect(page).toHaveURL(/\/cobrancas$/);
  });

  test("o valor dentro de um selo herda a cor do selo, visível ou escondido", async ({ page }) => {
    await page.goto("/clientes");
    // Um seletor genérico de "span" dentro dos selos já transformou o <Money> em outro selo,
    // cinza, dentro do selo vermelho ou verde.
    const sameColorAsChip = () =>
      page.$$eval(".client-card-health [data-financial-value]", (values) =>
        values.map((value) => {
          const own = getComputedStyle(value);
          const chip = getComputedStyle(value.parentElement!);
          return own.color === chip.color && own.backgroundColor === "rgba(0, 0, 0, 0)";
        }),
      );
    const visible = await sameColorAsChip();
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.every(Boolean)).toBe(true);

    // Esconder valores mora no menu do perfil.
    await page.getByRole("button", { name: "Abrir menu do perfil" }).click();
    await page.getByRole("button", { name: /esconder valores/i }).click();
    const hidden = await page.$$eval(".client-card-health [data-financial-value]", (values) =>
      values.map(
        (value) =>
          getComputedStyle(value, "::after").webkitTextFillColor ===
          getComputedStyle(value.parentElement!).color,
      ),
    );
    expect(hidden.every(Boolean)).toBe(true);
  });

  test("as ações do topo de Cobranças não estouram a largura do celular", async ({ page }) => {
    await page.setViewportSize({ height: 900, width: 360 });
    await page.goto("/cobrancas");
    await expect(page.getByRole("button", { name: "Exportar" })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
  });

  test("as ações do topo de Alertas não estouram a largura do celular", async ({ page }) => {
    await page.setViewportSize({ height: 900, width: 360 });
    await page.goto("/alertas");
    await expect(page.getByRole("link", { name: "Configurar alertas" })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
  });

  test("nenhuma página principal estoura a menor largura de celular", async ({ page }) => {
    await page.setViewportSize({ height: 640, width: 320 });
    await page.goto("/clientes");
    const client = await page.locator('a[href^="/clientes/0"]').first().getAttribute("href");
    const paths = [
      "/dashboard",
      "/clientes",
      client!,
      "/cobrancas",
      "/despesas",
      "/financeiro",
      "/financeiro/organizar",
      "/produtos",
      "/dominios",
      "/alertas",
      "/extrato",
      "/busca?q=site",
      "/relatorios",
      "/servicos",
    ];
    for (const path of paths) {
      await page.goto(path);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: path })
        .toBeLessThanOrEqual(320);
    }
  });

  test("o menu de exportar abre inteiro dentro da tela do celular", async ({ page }) => {
    await page.setViewportSize({ height: 740, width: 360 });
    await page.goto("/cobrancas");
    await page.getByRole("button", { name: "Exportar" }).click();
    const box = await page.locator(".export-menu__list").boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  });

  test("os campos têm letra de 16px no celular para o iOS não aproximar a tela", async ({
    page,
  }) => {
    await page.setViewportSize({ height: 740, width: 360 });
    await page.goto("/clientes/novo");
    const sizes = await page
      .locator("#conteudo")
      .locator(
        'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea',
      )
      .evaluateAll((fields) => fields.map((field) => parseFloat(getComputedStyle(field).fontSize)));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
  });

  test("a ficha do cliente e a folha do relatório cabem na largura do celular", async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: 360 });
    const open = async (list: string, prefix: string) => {
      await page.goto(list);
      const href = await page.locator(`a[href^="${prefix}0"]`).first().getAttribute("href");
      return href!.match(/^\/[a-z]+\/[0-9a-f-]{36}/)![0];
    };
    const client = await open("/clientes", "/clientes/");
    const report = await open("/relatorios", "/relatorios/");
    for (const path of [client, `${report}/imprimir`]) {
      await page.goto(path);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        .toBe(true);
    }
  });

  test("o valor aceita teclado de celular e troca o que está selecionado", async ({ page }) => {
    await page.goto("/despesas?action=new-expense");
    const amount = page.locator('[data-field="amount"]').first();
    await expect(amount).toBeVisible();
    await amount.click();
    // `insertText` dispara só o evento de entrada, como o teclado virtual do Android.
    await expect(async () => {
      await amount.press("Delete");
      for (const digit of "1500") await page.keyboard.insertText(digit);
      await expect(amount).toHaveValue(/^R\$\s15,00$/, { timeout: 1_000 });
    }).toPass();

    await amount.press("ControlOrMeta+a");
    for (const digit of "2000") await amount.press(digit);
    await expect(amount).toHaveValue(/^R\$\s20,00$/);
  });

  test("barra envio, confirmação e ação direta, mas deixa buscar e filtrar", async ({ page }) => {
    // "Tudo", porque o vencimento fictício é relativo a hoje e no fim do mês cai no seguinte.
    await page.goto("/cobrancas?period=all");
    const charge = "Banner para campanha de inverno";

    // Envio de formulário: o pagamento não é registrado e a pessoa continua onde estava.
    await page.getByRole("button", { name: `Receber ${charge}` }).click();
    await page.getByRole("button", { name: "Marcar como paga" }).click();
    await expect(page.getByText(notice)).toBeVisible();
    await expect(page).toHaveURL(/\/cobrancas\?period=all$/);
    await page.getByRole("button", { name: "Voltar" }).click();

    // Confirmação destrutiva: o aviso vem antes de o diálogo abrir.
    const row = page.locator("article").filter({ hasText: charge });
    await row.getByRole("button", { exact: true, name: charge }).click();
    await row.getByRole("button", { exact: true, name: "Excluir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText(notice)).toBeVisible();

    // Busca é só navegação: continua funcionando.
    // A busca nasce somente leitura (contra gerenciadores de senha) e libera no primeiro clique.
    const search = page.getByRole("searchbox", { name: "Buscar cobranças" });
    await search.click();
    await search.fill("Banner");
    await page.getByRole("button", { name: "Filtrar" }).click();
    await expect(page).toHaveURL(/\/cobrancas\?q=Banner/);
    await expect(page.locator("article.record-row")).toHaveCount(1);
    await expect(row).toBeVisible();
  });

  test("o servidor recusa a ação mesmo quando o navegador é contornado", async ({ page }) => {
    await page.goto("/clientes/novo");
    await page
      .getByLabel("Nome da empresa ou do cliente", { exact: true })
      .fill("Cliente do visitante");
    // `form.submit()` não dispara o evento que o guarda do navegador intercepta: o
    // formulário vai direto ao servidor, como faria alguém sem JavaScript.
    await page
      .locator("form")
      .filter({ has: page.getByLabel("Nome da empresa ou do cliente", { exact: true }) })
      .evaluate((form: HTMLFormElement) => form.submit());

    await expect(page).toHaveURL(/\/login\?status=guest$/, { timeout: 15_000 });
    await expect(page.getByText(notice)).toBeVisible();

    await page.goto("/clientes");
    await expect(page.getByText("Cliente do visitante")).toHaveCount(0);
  });

  test("sai do modo visitante e volta a exigir login", async ({ page }) => {
    await page.getByRole("button", { name: "Abrir menu do perfil" }).click();
    await page.getByRole("button", { name: "Sair do modo visitante" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=/);
    // O cadastro de verdade continua fora do alcance do visitante.
    await page.getByRole("button", { name: "Explorar como visitante" }).click();
    await page.goto("/onboarding");
    await expect(page).toHaveURL(/\/login\?next=/);
  });
});
