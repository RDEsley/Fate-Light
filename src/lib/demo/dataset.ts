import { addDays } from "@/features/mvp/format";
import { addMonths, monthStartOf } from "@/features/reports/periods";
import { foldSearchText } from "@/features/search/list-query";
import type { Database } from "@/types/database.generated";

type Tables = Database["public"]["Tables"];
type Row<Name extends keyof Tables> = Tables[Name]["Row"];
type DirectoryRow = Database["public"]["Views"]["client_directory"]["Row"];

/** Identidade fixa do visitante. Nenhum destes ids existe no banco real. */
export const demoUserId = "10000000-0000-4000-8000-000000000001";
export const demoWorkspaceId = "10000000-0000-4000-8000-000000000002";
export const demoProfile = {
  email: "visitante@example.com",
  fullName: "Visitante",
  timezone: "America/Sao_Paulo",
  workspaceName: "Estúdio Horizonte",
};

const id = (group: number, index: number) =>
  `${String(group).padStart(8, "0")}-0000-4000-8000-${String(index).padStart(12, "0")}`;

const client = (index: number) => id(2, index);
const entity = (index: number) => id(3, index);
const catalog = (index: number) => id(4, index);
const service = (index: number) => id(5, index);

export type DemoDataset = ReturnType<typeof buildDemoDataset>;

/**
 * Operação fictícia de uma agência pequena, sempre relativa a hoje: há o que venceu, o
 * que vence esta semana e o que já foi pago, para toda tela ter o que mostrar. Nada aqui
 * vem do banco nem vai para ele — é só leitura, montada em memória a cada requisição.
 */
export function buildDemoDataset(today: string) {
  const day = (offset: number) => addDays(today, offset);
  const instant = (offset: number) => `${day(offset)}T12:00:00.000Z`;
  const audit = {
    created_at: instant(-400),
    created_by: demoUserId,
    updated_at: instant(-1),
    updated_by: demoUserId,
    workspace_id: demoWorkspaceId,
  };

  const clientRows: Omit<Row<"clients">, "search_text">[] = [
    {
      ...audit,
      // Endereço e CNPJ fictícios: o CNPJ só tem dígitos verificadores válidos.
      address_json: {
        city: "São Paulo",
        district: "Centro",
        line1: "Rua Exemplo, 100",
        postal_code: "01000-000",
        region: "SP",
      },
      archived_at: null,
      commercial_status: "active",
      commission_rate: 2.5,
      commission_threshold: 10000,
      details: "Contrato anual com reajuste em março. Aprovação de peças com a Ana, por e-mail.",
      email: "contato@paodourado.example",
      id: client(1),
      kind: "company",
      links: [{ label: "Instagram", url: "instagram.com/paodourado" }],
      name: "Padaria Pão Dourado",
      notes: "Prefere contato por WhatsApp no período da manhã.",
      phone: "(11) 98888-1010",
      responsible_name: "Ana Exemplo",
      tags: [],
      tax_id: "11222333000181",
      trade_name: "Pão Dourado Alimentos LTDA",
      website: "paodourado.example",
    },
    {
      ...audit,
      address_json: null,
      archived_at: null,
      commercial_status: "active",
      commission_rate: null,
      commission_threshold: null,
      details: null,
      email: "financeiro@clinicabemviver.example",
      id: client(2),
      kind: "company",
      links: [],
      name: "Clínica Bem Viver",
      notes: null,
      phone: "(11) 3333-2020",
      responsible_name: null,
      tags: [],
      tax_id: null,
      trade_name: "Bem Viver Saúde Integrada",
      website: "clinicabemviver.example",
    },
    {
      ...audit,
      address_json: null,
      archived_at: null,
      commercial_status: "active",
      commission_rate: null,
      commission_threshold: null,
      details: null,
      email: "ola@verdefolha.example",
      id: client(3),
      kind: "company",
      links: [],
      name: "Loja Verde Folha",
      notes: null,
      phone: null,
      responsible_name: null,
      tags: [],
      tax_id: null,
      trade_name: "Verde Folha Jardinagem",
      website: "verdefolha.example",
    },
    {
      ...audit,
      address_json: null,
      archived_at: null,
      commercial_status: "pending",
      commission_rate: null,
      commission_threshold: null,
      details: null,
      email: "contato@studiomovimento.example",
      id: client(4),
      kind: "company",
      links: [],
      name: "Studio Movimento",
      notes: "Serviço pausado até a reforma do espaço terminar.",
      phone: "(11) 97777-4040",
      responsible_name: null,
      tags: [],
      tax_id: null,
      trade_name: null,
      website: "studiomovimento.example",
    },
    {
      ...audit,
      address_json: null,
      archived_at: null,
      commercial_status: "budget",
      commission_rate: null,
      commission_threshold: null,
      details: null,
      email: null,
      id: client(5),
      kind: "company",
      links: [],
      name: "Auto Center Rota 10",
      notes: "Orçamento de site e tráfego enviado; aguardando retorno.",
      phone: "(11) 96666-5050",
      responsible_name: null,
      tags: [],
      tax_id: null,
      trade_name: null,
      website: null,
    },
    {
      ...audit,
      address_json: null,
      archived_at: null,
      commercial_status: "inactive",
      commission_rate: null,
      commission_threshold: null,
      details: null,
      email: "oi@cafedaesquina.example",
      id: client(6),
      kind: "company",
      links: [],
      name: "Café da Esquina",
      notes: null,
      phone: null,
      responsible_name: null,
      tags: [],
      tax_id: null,
      trade_name: null,
      website: "cafedaesquina.example",
    },
  ];
  // Espelha a coluna gerada `search_text` do banco, usada na busca sem acentos.
  const clients: Row<"clients">[] = clientRows.map((row) => ({
    ...row,
    search_text: foldSearchText(
      [row.name, row.trade_name, row.responsible_name].filter(Boolean).join(" "),
    ),
  }));

  const clientEntities: Row<"client_entities">[] = [
    ["Unidade Centro", 1],
    ["Unidade Zona Norte", 2],
  ].map(([displayName, index]) => ({
    ...audit,
    archived_at: null,
    client_id: client(2),
    display_name: String(displayName),
    email: null,
    entity_type: "company",
    id: entity(Number(index)),
    legal_name: null,
    notes: null,
    phone: null,
    search_text: foldSearchText(String(displayName)),
    status: "active",
    tax_id: null,
    website: null,
  }));

  // Contatos adicionais da ficha: telefones e e-mails só em faixas reservadas a exemplo.
  const clientContacts: Row<"client_contacts">[] = [
    { email: null, name: "Ana Exemplo", phone: "(11) 98888-1011", role: "WhatsApp" },
    {
      email: "financeiro@paodourado.example",
      name: "Carlos do financeiro",
      phone: null,
      role: "Financeiro",
    },
  ].map((contact, index) => ({
    ...audit,
    ...contact,
    archived_at: null,
    client_id: client(1),
    id: id(13, index + 1),
    is_primary: false,
  }));

  // Um contrato fictício que termina em breve, para a ficha mostrar o aviso.
  const clientContracts: Row<"client_contracts">[] = [
    {
      ...audit,
      archived_at: null,
      auto_renews: true,
      client_id: client(1),
      document_mime: null,
      document_path: null,
      document_size: null,
      ends_on: day(20),
      id: id(14, 1),
      minimum_term: "6 meses",
      notes: "Reajuste anual pelo IPCA.",
      reminder_alert_id: null,
      starts_on: day(-345),
      termination_fee: "1 mensalidade",
      title: "Gestão de tráfego pago",
    },
  ];

  const catalogItem = (
    index: number,
    name: string,
    price: number,
    billing: string,
    description: string,
    adjustment: [number, number] | null = null,
  ): Row<"services"> => ({
    ...audit,
    active: true,
    archived_at: null,
    default_adjustment_interval_months: adjustment?.[0] ?? null,
    default_adjustment_rate: adjustment?.[1] ?? null,
    default_billing_type: billing,
    default_component_kind: "service",
    default_financial_nature: "own_revenue",
    default_price: price,
    description,
    id: catalog(index),
    name,
  });

  const services: Row<"services">[] = [
    catalogItem(
      1,
      "Gestão de tráfego pago",
      1500,
      "monthly",
      "Campanhas e relatório mensal",
      [12, 5.5],
    ),
    catalogItem(2, "Gestão de redes sociais", 1200, "monthly", "Planejamento, posts e respostas"),
    catalogItem(3, "Site institucional", 4800, "single", "Projeto, layout e publicação"),
    catalogItem(4, "Manutenção de site", 250, "monthly", "Atualizações e backup"),
  ];

  const clientService = (
    index: number,
    values: Pick<Row<"client_services">, "client_id" | "name" | "list_price" | "start_date"> &
      Partial<Row<"client_services">>,
  ): Row<"client_services"> => ({
    ...audit,
    additional_fee: 0,
    additional_fee_is_revenue: true,
    adjustment_interval_months: null,
    adjustment_rate: null,
    adjustment_repeats: true,
    adjustment_target_price: null,
    billing_type: "monthly",
    client_entity_id: null,
    company_revenue: values.list_price,
    description: null,
    discount_type: "none",
    discount_value: 0,
    ended_at: null,
    id: service(index),
    installment_count: 1,
    media_budget: 0,
    next_adjustment_date: null,
    next_due_date: null,
    notes: null,
    promotional_cycles: null,
    promotional_cycles_used: 0,
    promotional_price: null,
    service_id: null,
    status: "active",
    ...values,
  });

  const clientServices: Row<"client_services">[] = [
    clientService(1, {
      adjustment_interval_months: 12,
      adjustment_rate: 5.5,
      client_id: client(1),
      list_price: 1500,
      media_budget: 2000,
      name: "Gestão de tráfego pago",
      next_adjustment_date: day(165),
      next_due_date: day(26),
      service_id: catalog(1),
      start_date: day(-200),
    }),
    clientService(2, {
      client_id: client(1),
      list_price: 250,
      name: "Manutenção de site",
      next_due_date: day(12),
      service_id: catalog(4),
      start_date: day(-320),
    }),
    clientService(3, {
      client_entity_id: entity(1),
      client_id: client(2),
      company_revenue: 1080,
      discount_type: "percentage",
      discount_value: 10,
      list_price: 1200,
      name: "Gestão de redes sociais",
      next_due_date: day(3),
      service_id: catalog(2),
      start_date: day(-95),
    }),
    clientService(4, {
      client_entity_id: entity(2),
      client_id: client(2),
      list_price: 1500,
      media_budget: 1200,
      name: "Gestão de tráfego pago",
      next_due_date: day(18),
      promotional_cycles: 3,
      promotional_cycles_used: 2,
      promotional_price: 900,
      service_id: catalog(1),
      start_date: day(-40),
    }),
    clientService(5, {
      billing_type: "single",
      client_id: client(3),
      installment_count: 4,
      list_price: 4800,
      name: "Site institucional",
      next_due_date: day(21),
      service_id: catalog(3),
      start_date: day(-70),
    }),
    clientService(6, {
      client_id: client(4),
      list_price: 1200,
      name: "Gestão de redes sociais",
      service_id: catalog(2),
      start_date: day(-150),
      status: "paused",
    }),
  ];

  const charge = (
    index: number,
    values: Pick<Row<"charges">, "client_id" | "company_revenue" | "description" | "due_date"> &
      Partial<Row<"charges">>,
  ): Row<"charges"> => {
    const row = {
      ...audit,
      additional_fee: 0,
      additional_fee_is_revenue: true,
      billing_day: values.due_date ? Number(values.due_date.slice(8, 10)) : null,
      cancel_reason: null,
      cancel_reason_code: null,
      cancelled_at: null,
      client_entity_id: null,
      client_service_id: null,
      delay_reason: null,
      delay_reason_code: null,
      delay_recorded_at: null,
      id: id(6, index),
      media_budget: 0,
      notes: null,
      paid_at: null,
      payment_method: null,
      product_id: null,
      product_month: null,
      reminded_at: null,
      source_charge_id: null,
      status: "pending",
      ...values,
    };
    return {
      ...row,
      gross_total: row.company_revenue + row.media_budget + row.additional_fee,
    };
  };
  const paid = (offset: number, method: string) => ({
    paid_at: instant(offset),
    payment_method: method,
    status: "paid",
  });

  // Produto da própria agência (ADR-0043): receita variável, registrada só quando cai.
  const productId = id(21, 1);
  const ownProducts: Row<"own_products">[] = [
    {
      ...audit,
      id: productId,
      kind: "system",
      name: "Agenda Horizonte",
      notes: null,
      payer: "Assinantes",
      payment_day: 5,
      started_on: day(-210),
      status: "active",
      updated_by: demoUserId,
      url: "https://agenda.estudiohorizonte.example",
    },
  ];
  const monthBack = (offset: number, dayOfMonth = 1) => {
    const [year = 0, month = 1] = day(0).split("-").map(Number);
    return new Date(Date.UTC(year, month - 1 - offset, dayOfMonth)).toISOString().slice(0, 10);
  };

  const charges: Row<"charges">[] = [
    ...[612.4, 845, 790.5, 1120.3, 980].map((amount, index) => {
      const offset = 6 - index;
      return charge(60 + index, {
        client_id: null,
        company_revenue: amount,
        description: `Receita de ${monthBack(offset).slice(5, 7)}/${monthBack(offset).slice(0, 4)}`,
        due_date: monthBack(offset, 7),
        paid_at: `${monthBack(offset, 7)}T12:00:00.000Z`,
        payment_method: "Pix",
        product_id: productId,
        product_month: monthBack(offset),
        status: "paid",
      });
    }),
    charge(1, {
      client_id: client(1),
      client_service_id: service(1),
      company_revenue: 1500,
      description: "Gestão de tráfego pago",
      due_date: day(-4),
      media_budget: 2000,
    }),
    charge(2, {
      client_id: client(3),
      client_service_id: service(5),
      company_revenue: 1200,
      delay_reason: "Cliente pediu mais prazo",
      delay_reason_code: "client_requested",
      delay_recorded_at: instant(-6),
      description: "Site institucional — parcela 3 de 4",
      due_date: day(-9),
    }),
    charge(3, {
      client_entity_id: entity(1),
      client_id: client(2),
      client_service_id: service(3),
      company_revenue: 1080,
      description: "Gestão de redes sociais",
      due_date: day(3),
    }),
    charge(4, {
      additional_fee: 150,
      additional_fee_is_revenue: false,
      client_id: client(3),
      company_revenue: 450,
      description: "Banner para campanha de inverno",
      due_date: day(1),
    }),
    charge(5, {
      client_id: client(1),
      client_service_id: service(2),
      company_revenue: 250,
      description: "Manutenção de site",
      due_date: day(12),
    }),
    charge(6, {
      client_entity_id: entity(2),
      client_id: client(2),
      client_service_id: service(4),
      company_revenue: 900,
      description: "Gestão de tráfego pago",
      due_date: day(18),
      media_budget: 1200,
    }),
    charge(7, {
      client_id: client(1),
      client_service_id: service(1),
      company_revenue: 1500,
      description: "Gestão de tráfego pago",
      due_date: day(-34),
      media_budget: 2000,
      ...paid(-33, "Pix"),
    }),
    charge(8, {
      client_entity_id: entity(1),
      client_id: client(2),
      client_service_id: service(3),
      company_revenue: 1080,
      description: "Gestão de redes sociais",
      due_date: day(-27),
      ...paid(-27, "Boleto"),
    }),
    charge(9, {
      client_id: client(3),
      client_service_id: service(5),
      company_revenue: 1200,
      description: "Site institucional — parcela 2 de 4",
      due_date: day(-39),
      ...paid(-38, "Pix"),
    }),
    charge(10, {
      client_id: client(1),
      client_service_id: service(2),
      company_revenue: 250,
      description: "Manutenção de site",
      due_date: day(-18),
      ...paid(-17, "Pix"),
    }),
    charge(11, {
      client_entity_id: entity(2),
      client_id: client(2),
      client_service_id: service(4),
      company_revenue: 900,
      description: "Gestão de tráfego pago",
      due_date: day(-12),
      media_budget: 1200,
      ...paid(-11, "Cartão"),
    }),
    charge(13, {
      client_entity_id: entity(2),
      client_id: client(2),
      company_revenue: 1900,
      description: "Landing page da campanha de check-up",
      due_date: day(-2),
      ...paid(-1, "Pix"),
    }),
    charge(14, {
      client_id: client(1),
      company_revenue: 600,
      description: "Consultoria de anúncios",
      due_date: day(0),
      ...paid(0, "Pix"),
    }),
    charge(15, {
      client_id: client(3),
      company_revenue: 950,
      description: "Identidade visual da loja",
      due_date: day(-3),
      ...paid(-3, "Transferência"),
    }),
    charge(16, {
      client_id: client(3),
      client_service_id: service(5),
      company_revenue: 1200,
      description: "Site institucional — parcela 1 de 4",
      due_date: day(-69),
      ...paid(-69, "Pix"),
    }),
    charge(12, {
      cancel_reason: "Serviço pausado a pedido do cliente",
      cancel_reason_code: "renegotiated",
      cancelled_at: instant(-19),
      client_id: client(4),
      client_service_id: service(6),
      company_revenue: 1200,
      description: "Gestão de redes sociais",
      due_date: day(-20),
      status: "cancelled",
    }),
    // Dívidas antigas: dão ao assistente um caso real de "mais de 30 dias".
    charge(17, {
      client_id: client(4),
      company_revenue: 1350,
      description: "Campanha de matrículas",
      due_date: day(-47),
    }),
    charge(18, {
      client_id: client(5),
      company_revenue: 780,
      description: "Manutenção do site da oficina",
      due_date: day(-36),
    }),
    // Última parcela só sai quando o cliente aprovar o site: sem data prevista (ADR-0032).
    charge(20, {
      client_id: client(3),
      client_service_id: service(5),
      company_revenue: 1200,
      description: "Site institucional — parcela 4 de 4",
      due_date: null,
    }),
    // Extra recebido junto de um pagamento (ADR-0030): lançamento à parte, ligado à origem.
    charge(19, {
      additional_fee: 300,
      client_id: client(1),
      company_revenue: 0,
      description: "Comissão por aumento de vendas",
      due_date: day(-33),
      notes: "Recebido junto de “Gestão de tráfego pago”.",
      source_charge_id: id(6, 7),
      ...paid(-33, "Pix"),
    }),
  ];

  const expense = (
    index: number,
    values: Pick<Row<"expenses">, "amount" | "category" | "description" | "due_date"> &
      Partial<Row<"expenses">>,
  ): Row<"expenses"> => ({
    ...audit,
    auto_pay: false,
    billing_day: Number(values.due_date.slice(8, 10)),
    client_entity_id: null,
    client_id: null,
    company_paid_amount: null,
    debt_id: null,
    domain_id: null,
    domain_renewal_on: null,
    expense_scope: "company",
    expense_type: "fixed",
    id: id(7, index),
    notes: null,
    paid_at: null,
    outside_payer: null,
    outside_source: null,
    paid_by_company: true,
    payment_method: values.status === "paid" ? "Pix" : null,
    product_id: null,
    recurrence_active: false,
    recurrence_frequency: null,
    recurrence_group_id: null,
    recurrence_sequence: null,
    reimbursed_by: null,
    status: "pending",
    ...values,
  });
  const monthly = (group: number, sequence: number) => ({
    recurrence_active: true,
    recurrence_frequency: "monthly",
    recurrence_group_id: id(8, group),
    recurrence_sequence: sequence,
  });

  const expenses: Row<"expenses">[] = [
    expense(1, {
      amount: 249,
      category: "tools",
      description: "Ferramenta de automação",
      due_date: day(-2),
      ...monthly(2, 5),
    }),
    expense(2, {
      amount: 189.9,
      category: "hosting",
      description: "Hospedagem dos sites",
      due_date: day(5),
      ...monthly(1, 4),
    }),
    expense(3, {
      amount: 800,
      category: "staff_contractors",
      client_entity_id: entity(1),
      client_id: client(2),
      description: "Freelancer — vídeo institucional",
      due_date: day(8),
      expense_type: "variable",
    }),
    expense(4, {
      amount: 120,
      category: "artificial_intelligence",
      description: "Assinatura de IA",
      due_date: day(15),
      ...monthly(3, 2),
    }),
    expense(5, {
      amount: 300,
      category: "marketing",
      client_id: client(1),
      description: "Impulsionamento extra",
      due_date: day(-14),
      expense_type: "variable",
      paid_at: instant(-14),
      status: "paid",
    }),
    expense(6, {
      amount: 189.9,
      category: "hosting",
      description: "Hospedagem dos sites",
      product_id: id(21, 1),
      due_date: day(-25),
      paid_at: instant(-25),
      status: "paid",
      ...monthly(1, 3),
    }),
    expense(8, {
      amount: 450,
      category: "other",
      description: "Contabilidade",
      due_date: day(-1),
      paid_at: instant(-1),
      status: "paid",
      ...monthly(4, 6),
    }),
    expense(9, {
      amount: 89.9,
      category: "tools",
      description: "Banco de imagens",
      due_date: day(0),
      paid_at: instant(0),
      status: "paid",
      ...monthly(5, 3),
    }),
    expense(7, {
      amount: 249,
      category: "tools",
      description: "Ferramenta de automação",
      due_date: day(-32),
      paid_at: instant(-31),
      status: "paid",
      ...monthly(2, 4),
    }),
    // Categoria criada pelo usuário (ADR-0034): o nome fica na despesa e na lista de opções.
    expense(20, {
      amount: 450,
      category: "Coworking",
      description: "Mesa no coworking",
      due_date: day(9),
    }),
    // Naturezas fora do resultado da empresa (ADR-0036), uma delas em débito automático.
    expense(21, {
      amount: 780,
      auto_pay: true,
      category: "other",
      description: "Consórcio",
      due_date: day(40),
      expense_scope: "third_party",
      reimbursed_by: "Pessoa Exemplo",
      ...monthly(6, 8),
    }),
    expense(22, {
      amount: 99.9,
      category: "other",
      description: "Plano de celular pessoal",
      due_date: day(44),
      expense_scope: "personal",
      // Pago do próprio bolso: fica na lista, mas fora do caixa da empresa (ADR-0037).
      paid_by_company: false,
    }),
    // Pessoal pago pela conta da empresa: entra nas despesas pagas e no resultado (ADR-0037).
    expense(23, {
      amount: 4.5,
      category: "other",
      description: "Armazenamento na nuvem",
      due_date: day(-2),
      expense_scope: "personal",
      paid_at: instant(-2),
      paid_by_company: true,
      status: "paid",
    }),
    // Parcela ligada a uma dívida (ADR-0044): pagar reduz o saldo devedor.
    expense(30, {
      amount: 420,
      category: "other",
      debt_id: id(25, 1),
      description: "Parcela: Financiamento da câmera",
      due_date: day(12),
      ...monthly(7, 6),
    }),
    // Recargas avulsas de mesmo nome e intervalo mensal: o sistema sugere a recorrência.
    ...[-63, -33, -3].map((offset, index) =>
      expense(25 + index, {
        amount: 100,
        category: "artificial_intelligence",
        description: "Recarga de créditos",
        due_date: day(offset),
        expense_type: "variable",
        paid_at: instant(offset),
        status: "paid",
      }),
    ),
    // Pagamento dividido (ADR-0041): parte da conta da empresa, o resto emprestado.
    expense(24, {
      amount: 3000,
      category: "other",
      company_paid_amount: 2500,
      description: "Notebook de trabalho",
      due_date: day(-5),
      expense_type: "variable",
      outside_payer: "Pessoa Exemplo",
      outside_source: "loan",
      paid_at: instant(-5),
      status: "paid",
    }),
  ];

  const expenseCategories: Row<"expense_categories">[] = ["Contabilidade", "Coworking"].map(
    (name, index) => ({
      ...audit,
      active: true,
      archived_at: null,
      color: null,
      default_nature: "operating_expense",
      id: id(15, index + 1),
      name,
    }),
  );

  const domain = (
    index: number,
    values: Pick<Row<"domains">, "client_id" | "domain" | "expires_on"> & Partial<Row<"domains">>,
  ): Row<"domains"> => ({
    ...audit,
    auto_renew: false,
    client_entity_id: null,
    cost: 40,
    id: id(9, index),
    notes: null,
    payment_responsibility: "Cliente",
    product_id: null,
    registrar: "registro.br",
    status: "active",
    ...values,
  });

  const domains: Row<"domains">[] = [
    domain(1, { client_id: client(4), domain: "studiomovimento.example", expires_on: day(-3) }),
    domain(2, {
      client_id: client(1),
      domain: "paodourado.example",
      expires_on: day(5),
      notes: "Renovação combinada para ser repassada na próxima mensalidade.",
      payment_responsibility: "Estúdio Horizonte",
    }),
    domain(3, {
      auto_renew: true,
      client_entity_id: entity(1),
      client_id: client(2),
      domain: "clinicabemviver.example",
      expires_on: day(21),
    }),
    domain(4, {
      client_id: client(3),
      cost: 59.9,
      domain: "verdefolha.example",
      expires_on: day(190),
    }),
    domain(5, {
      client_id: client(6),
      domain: "cafedaesquina.example",
      expires_on: day(90),
      status: "cancelled",
    }),
    // O site da própria agência: domínio sem cliente, pago pela empresa.
    domain(6, {
      auto_renew: true,
      client_id: null,
      cost: 70,
      domain: "estudiohorizonte.example",
      expires_on: day(48),
      payment_responsibility: "Empresa",
    }),
  ];

  const manualAlerts: Row<"manual_alerts">[] = [
    {
      ...audit,
      amount: null,
      charge_id: null,
      client_id: client(2),
      due_on: day(-1),
      id: id(10, 1),
      notes: "Consolidar resultados de tráfego e redes da Clínica Bem Viver.",
      recurrence: "none",
      recurrence_anchor_on: day(-1),
      resolved_at: null,
      severity: "danger",
      state: "open",
      title: "Enviar relatório trimestral",
    },
    {
      ...audit,
      amount: 1609.6,
      charge_id: null,
      client_id: client(1),
      due_on: day(4),
      id: id(10, 2),
      notes: null,
      recurrence: "annual",
      recurrence_anchor_on: day(4),
      resolved_at: null,
      severity: "warning",
      state: "open",
      title: "Renovar contrato da Padaria Pão Dourado",
    },
  ];

  const activity = (
    index: number,
    offset: number,
    entityType: string,
    action: string,
    summary: string,
    clientId: string | null,
    entityId: string,
  ): Row<"activity_events"> => ({
    action,
    actor_user_id: demoUserId,
    client_id: clientId,
    entity_id: entityId,
    entity_type: entityType,
    event_data: {},
    id: id(12, index),
    occurred_at: instant(offset),
    summary,
    workspace_id: demoWorkspaceId,
  });

  const activityEvents: Row<"activity_events">[] = [
    activity(
      9,
      0,
      "charge",
      "paid",
      "Pagamento registrado: Consultoria de anúncios",
      client(1),
      id(6, 14),
    ),
    activity(
      10,
      -1,
      "charge",
      "paid",
      "Pagamento registrado: Landing page da campanha de check-up",
      client(2),
      id(6, 13),
    ),
    activity(
      1,
      -1,
      "charge",
      "created",
      "Cobrança avulsa criada: Banner para campanha de inverno",
      client(3),
      id(6, 4),
    ),
    activity(
      2,
      -6,
      "charge",
      "updated",
      "Motivo do atraso registrado em Site institucional",
      client(3),
      id(6, 2),
    ),
    activity(
      3,
      -11,
      "charge",
      "paid",
      "Pagamento registrado: Gestão de tráfego pago",
      client(2),
      id(6, 11),
    ),
    activity(4, -14, "expense", "paid", "Despesa paga: Impulsionamento extra", client(1), id(7, 5)),
    activity(
      5,
      -17,
      "charge",
      "paid",
      "Pagamento registrado: Manutenção de site",
      client(1),
      id(6, 10),
    ),
    activity(
      6,
      -19,
      "charge",
      "cancelled",
      "Cobrança cancelada: Gestão de redes sociais",
      client(4),
      id(6, 12),
    ),
    activity(
      7,
      -40,
      "client_service",
      "created",
      "Serviço aplicado: Gestão de tráfego pago",
      client(2),
      service(4),
    ),
    activity(8, -70, "client", "created", "Cliente criado: Loja Verde Folha", client(3), client(3)),
  ];

  const ownRevenue = (row: Row<"charges">) =>
    row.company_revenue + (row.additional_fee_is_revenue ? row.additional_fee : 0);
  const statusRank: Record<string, number> = { active: 0, pending: 1, budget: 2, inactive: 3 };
  // Como na view: cobrança de serviço pausado não conta como vencida (ADR-0015).
  const pausedServices = new Set(
    clientServices.filter((item) => item.status === "paused").map((item) => item.id),
  );

  const clientDirectory: DirectoryRow[] = clients.map((entry) => {
    const own = clientServices.filter((item) => item.client_id === entry.id);
    const overdue = charges.filter(
      (item) =>
        item.client_id === entry.id &&
        item.status === "pending" &&
        (item.gross_total ?? 0) > 0 &&
        item.due_date !== null &&
        item.due_date < today &&
        !(item.client_service_id && pausedServices.has(item.client_service_id)),
    );
    return {
      active_entities: clientEntities.filter(
        (item) => item.client_id === entry.id && item.status === "active" && !item.archived_at,
      ).length,
      active_services: own.filter((item) => item.status === "active").length,
      archived_at: entry.archived_at,
      commercial_status: entry.commercial_status,
      email: entry.email,
      expiring_domains: domains.filter(
        (item) =>
          item.client_id === entry.id && item.status === "active" && item.expires_on <= day(30),
      ).length,
      first_paid_at:
        charges
          .flatMap((item) =>
            item.client_id === entry.id && item.status === "paid" && item.paid_at
              ? [item.paid_at]
              : [],
          )
          .sort()[0] ?? null,
      first_service_start: own.map((item) => item.start_date).sort()[0] ?? null,
      id: entry.id,
      lifetime_revenue: charges
        .filter((item) => item.client_id === entry.id && item.status === "paid")
        .reduce((total, item) => total + ownRevenue(item), 0),
      links: entry.links,
      name: entry.name,
      notes: entry.notes,
      // Bruto, como na view: é o que o cliente deve, com a verba de mídia.
      overdue_amount: overdue.reduce((total, item) => total + (item.gross_total ?? 0), 0),
      overdue_charges: overdue.length,
      phone: entry.phone,
      status_rank: statusRank[entry.commercial_status] ?? 9,
      trade_name: entry.trade_name,
      website: entry.website,
      workspace_id: demoWorkspaceId,
    };
  });

  const profiles: Row<"profiles">[] = [
    {
      account_status: "active",
      created_at: audit.created_at,
      full_name: demoProfile.fullName,
      id: demoUserId,
      last_seen_at: null,
      locale: "pt-BR",
      phone: null,
      theme: "light",
      timezone: demoProfile.timezone,
      updated_at: audit.updated_at,
    },
  ];

  const workspaces: Row<"workspaces">[] = [
    {
      archived_at: null,
      created_at: audit.created_at,
      created_by: demoUserId,
      currency: "BRL",
      id: demoWorkspaceId,
      name: demoProfile.workspaceName,
      status: "active",
      timezone: demoProfile.timezone,
      updated_at: audit.updated_at,
    },
  ];

  const workspaceSettings: Row<"workspace_settings">[] = [
    {
      accounting_basis: "cash",
      address_city: "São Paulo",
      address_district: "Centro",
      address_line1: "Rua das Flores, 100",
      address_line2: null,
      address_region: "SP",
      country_code: "BR",
      created_at: audit.created_at,
      date_format: "DD/MM/YYYY",
      default_alert_offsets: [1, 7, 15, 30],
      general_settings: {},
      legal_name: "Estúdio Horizonte Marketing LTDA",
      postal_code: "01000-000",
      tax_id: null,
      trade_name: demoProfile.workspaceName,
      updated_at: audit.updated_at,
      workspace_id: demoWorkspaceId,
    },
  ];

  // Relatórios: a padaria tem seis meses de gestão, a média de antes e um lembrete mensal
  // ligado ao vencimento; o relatório do mês passado ainda está em rascunho, para a Central de
  // atenção e /relatorios terem o que mostrar. A loja usa o modelo de e-commerce.
  const thisMonth = monthStartOf(today);
  const managementStart = addMonths(thisMonth, -6);
  const reportSettings: Row<"client_report_settings">[] = [
    {
      ...audit,
      client_id: client(1),
      cycle_start_day: null,
      id: id(16, 1),
      management_started_on: managementStart,
      reminder_active_from: addMonths(thisMonth, -3),
      reminder_anchor: "billing",
      reminder_day_of_month: null,
      reminder_frequency: "monthly",
      reminder_lead_days: 1,
      reminder_weekday: null,
      report_key: "pao-dourado",
      target_cost_per_result: 25,
      target_roas: null,
      template: "local_service",
    },
    {
      ...audit,
      client_id: client(3),
      cycle_start_day: null,
      id: id(16, 2),
      management_started_on: addMonths(thisMonth, -3),
      reminder_active_from: null,
      reminder_anchor: "day_of_month",
      reminder_day_of_month: 5,
      reminder_frequency: "off",
      reminder_lead_days: 1,
      reminder_weekday: null,
      report_key: "verde-folha",
      target_cost_per_result: null,
      target_roas: 4,
      template: "ecommerce",
    },
  ];

  const monthEnd = (start: string) => addDays(addMonths(start, 1), -1);
  const bakeryMonths = [
    { clicks: 1480, conversions: 41, impressions: 52000, spend: 1520 },
    { clicks: 1610, conversions: 48, impressions: 55400, spend: 1580 },
    { clicks: 1720, conversions: 55, impressions: 58100, spend: 1600 },
    { clicks: 1690, conversions: 52, impressions: 57300, spend: 1650 },
    { clicks: 1910, conversions: 63, impressions: 61800, spend: 1700 },
    { clicks: 2050, conversions: 71, impressions: 64200, spend: 1720 },
  ];
  const storeMonths = [
    { clicks: 3100, conversions: 58, impressions: 98000, revenue: 9800, spend: 2900 },
    { clicks: 3420, conversions: 66, impressions: 104000, revenue: 11900, spend: 3000 },
    { clicks: 3550, conversions: 74, impressions: 109500, revenue: 13600, spend: 3100 },
  ];
  const metric = (
    index: number,
    clientId: string,
    start: string,
    values: { clicks: number; conversions: number; impressions: number; spend: number } & {
      revenue?: number;
    },
    breakdowns: Row<"client_report_metrics">["breakdowns"] = {},
  ): Row<"client_report_metrics"> => ({
    ...audit,
    breakdowns,
    clicks: values.clicks,
    client_id: clientId,
    conversions: values.conversions,
    id: id(17, index),
    impressions: values.impressions,
    internal_note: null,
    period_end: monthEnd(start),
    period_kind: "month",
    period_start: start,
    revenue: values.revenue ?? null,
    source: "import",
    spend: values.spend,
  });
  const reportMetrics: Row<"client_report_metrics">[] = [
    {
      ...audit,
      breakdowns: {},
      clicks: 2100,
      client_id: client(1),
      conversions: 84,
      id: id(17, 1),
      impressions: 61000,
      internal_note: "Média de três meses de anúncios feitos pelo próprio cliente.",
      period_end: addDays(managementStart, -1),
      period_kind: "baseline",
      period_start: addMonths(managementStart, -3),
      revenue: null,
      source: "import",
      spend: 4200,
    },
    ...bakeryMonths.map((values, index) => {
      const start = addMonths(managementStart, index);
      const last = index === bakeryMonths.length - 1;
      return metric(
        index + 2,
        client(1),
        start,
        values,
        last
          ? {
              channels: [
                { label: "WhatsApp", value: 44 },
                { label: "Ligações", value: 18 },
                { label: "Formulário do site", value: 9 },
              ],
              regions: [
                { conversions: 39, label: "Centro" },
                { conversions: 21, label: "Vila Mariana" },
                { conversions: 11, label: "Mooca" },
              ],
              services: [
                { conversions: 37, label: "Encomendas para festas", spend: 820 },
                { conversions: 22, label: "Café da manhã corporativo", spend: 610 },
                { conversions: 12, label: "Bolos sob encomenda", spend: 290 },
              ],
            }
          : {},
      );
    }),
    ...storeMonths.map((values, index) =>
      metric(
        index + 20,
        client(3),
        addMonths(thisMonth, index - 3),
        values,
        index === storeMonths.length - 1
          ? {
              products: [
                { conversions: 31, label: "Kit de suculentas", revenue: 5400, spend: 1100 },
                { conversions: 24, label: "Vaso autoirrigável", revenue: 4700, spend: 1200 },
                { conversions: 19, label: "Terrário pequeno", revenue: 3500, spend: 800 },
              ],
            }
          : {},
      ),
    ),
  ];

  const lastMonth = addMonths(thisMonth, -1);
  const twoMonthsAgo = addMonths(thisMonth, -2);
  const clientReports: Row<"client_reports">[] = [
    {
      ...audit,
      actions: [
        {
          action: "Campanha de encomendas para festas com público de até 5 km.",
          front: "Anúncios",
          result: "Encomendas foram o serviço com mais contatos do mês.",
        },
      ],
      client_id: client(1),
      highlight: "Mês com mais contatos desde o começo da gestão, pelo mesmo investimento.",
      id: id(18, 1),
      next_steps: ["Testar anúncio de café da manhã corporativo às segundas."],
      period_end: monthEnd(twoMonthsAgo),
      period_kind: "month",
      period_start: twoMonthsAgo,
      sent_on: addDays(lastMonth, 4),
      status: "sent",
      template: "local_service",
    },
    {
      ...audit,
      actions: [
        {
          action: "Botão de WhatsApp fixo no site e resposta automática fora do horário.",
          front: "Site",
          result: "WhatsApp passou a responder por mais da metade dos contatos.",
        },
        {
          action: "Anúncios separados por bairro, com verba maior no Centro.",
          front: "Anúncios",
          result: "Centro concentrou 39 contatos.",
        },
      ],
      client_id: client(1),
      highlight: "Recorde de contatos e o menor custo por contato desde o início.",
      id: id(18, 2),
      next_steps: ["Levar a campanha de bairros para a Mooca.", "Revisar fotos do cardápio."],
      period_end: monthEnd(lastMonth),
      period_kind: "month",
      period_start: lastMonth,
      sent_on: null,
      status: "draft",
      template: "local_service",
    },
  ];

  // Chaves de exemplo: o resumo zerado não corresponde a chave nenhuma.
  const apiKey = (
    index: number,
    name: string,
    createdOffset: number,
    values: Partial<Row<"api_keys">> = {},
  ): Row<"api_keys"> => ({
    created_at: instant(createdOffset),
    created_by: demoUserId,
    id: id(19, index),
    key_hash: "0".repeat(64),
    last_used_at: null,
    name,
    prefix: `flk_exemplo${index}`,
    revoked_at: null,
    revoked_by: null,
    scopes: ["reports:write"],
    workspace_id: demoWorkspaceId,
    ...values,
  });
  const apiKeys = [
    apiKey(1, "Agente Google Ads", -40, { last_used_at: instant(-1) }),
    apiKey(2, "Planilha de resultados", -5),
    apiKey(3, "Teste antigo", -90, { revoked_at: instant(-41), revoked_by: demoUserId }),
  ];

  // Planejamento do dinheiro (ADR-0044): saldo conferido, destinos, separações e uma dívida.
  const destinationId = (index: number) => id(22, index);
  const destination = (
    index: number,
    values: Pick<Row<"money_destinations">, "balance" | "kind" | "name"> &
      Partial<Row<"money_destinations">>,
  ): Row<"money_destinations"> => ({
    ...audit,
    active: true,
    id: destinationId(index),
    monthly_plan: null,
    target_amount: null,
    target_date: null,
    ...values,
  });
  const moneyDestinations = [
    destination(1, { balance: 255.6, kind: "bills", name: "Contas e dívidas" }),
    destination(2, { balance: 0, kind: "living", name: "Gasto mensal" }),
    destination(3, {
      balance: 3000,
      kind: "reserve",
      monthly_plan: 1000,
      name: "Reserva de segurança",
    }),
    destination(4, { balance: 1200, kind: "investment", name: "Investimentos" }),
    destination(5, {
      balance: 1500,
      kind: "goal",
      monthly_plan: 600,
      name: "Notebook novo",
      target_amount: 6000,
      target_date: day(210),
    }),
  ];
  const separations = [
    { at: -40, items: [0, 0, 2000, 600, 1000], total: 4000 },
    { at: -9, items: [900, 0, 1000, 600, 500], total: 3000 },
  ];
  const moneyDistributions = separations.map(({ at, total }, index) => ({
    created_at: instant(at),
    created_by: demoUserId,
    id: id(23, index + 1),
    kind: "distribution",
    request_id: id(23, index + 101),
    total,
    undone_at: null as string | null,
    workspace_id: demoWorkspaceId,
  }));
  const moneyMovements: Row<"money_movements">[] = separations.flatMap(({ at, items }, index) =>
    items.flatMap((amount, position) =>
      amount
        ? [
            {
              amount,
              created_at: instant(at),
              destination_id: destinationId(position + 1),
              distribution_id: id(23, index + 1),
              expense_id: null,
              id: id(24, index * 10 + position + 1),
              workspace_id: demoWorkspaceId,
            },
          ]
        : [],
    ),
  );
  const balanceChecks: Row<"balance_checks">[] = [
    {
      amount: 18500,
      checked_on: day(-10),
      created_at: instant(-10),
      created_by: demoUserId,
      day_paid: 0,
      day_received: 0,
      day_third_party: 0,
      estimated_amount: null,
      id: id(26, 1),
      third_party_amount: 1500,
      workspace_id: demoWorkspaceId,
    },
  ];
  const debts: Row<"debts">[] = [
    {
      ...audit,
      balance: 3840,
      due_day: Number(day(12).slice(8, 10)),
      id: id(25, 1),
      initial_balance: 6000,
      installment: 420,
      monthly_rate: 2.9,
      name: "Financiamento da câmera",
    },
  ];
  const financialPlans: Row<"financial_plans">[] = [
    {
      ...audit,
      company_spending: 3200,
      personal_spending: 1800,
      profile: "balanced",
    },
  ];

  return {
    activity_events: activityEvents,
    api_keys: apiKeys,
    balance_checks: balanceChecks,
    charges,
    client_directory: clientDirectory,
    client_report_documents: [] as Row<"client_report_documents">[],
    client_report_metrics: reportMetrics,
    client_report_settings: reportSettings,
    client_reports: clientReports,
    client_contacts: clientContacts,
    client_contracts: clientContracts,
    client_entities: clientEntities,
    client_services: clientServices,
    clients,
    debts,
    domains,
    expense_categories: expenseCategories,
    expense_suggestion_dismissals: [] as Row<"expense_suggestion_dismissals">[],
    expenses,
    financial_plans: financialPlans,
    fiscal_documents: [],
    import_jobs: [],
    manual_alerts: manualAlerts,
    money_destinations: moneyDestinations,
    money_distributions: moneyDistributions,
    money_movements: moneyMovements,
    own_product_skips: [] as Row<"own_product_skips">[],
    own_products: ownProducts,
    profiles,
    services,
    workspace_settings: workspaceSettings,
    workspaces,
  };
}
