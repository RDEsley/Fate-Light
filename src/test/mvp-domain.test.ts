import {
  addDays,
  dashboardPeriodBounds,
  parseCustomRange,
  daysBetween,
  expiryLabel,
  formatCurrency,
  formatDatePtBr,
  formatDateTimePtBr,
  formatPercent,
  isoDateInTimeZone,
  looksLikeHost,
  monthBounds,
  parseDatePtBr,
} from "@/features/mvp/format";
import {
  chargeSchema,
  clientServiceSchema,
  domainSchema,
  ownRevenue,
} from "@/features/mvp/schemas";
import { addBillingPeriod, billingFrequencyLabel } from "@/features/mvp/recurrence";
import { databaseErrorMessage } from "@/features/mvp/messages";

describe("MVP financial boundaries", () => {
  const baseCharge = {
    additionalFee: "50",
    alreadyPaid: false,
    clientId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    clientServiceId: "",
    companyRevenue: "500",
    description: "Mensalidade",
    dueDate: "2026-08-10",
    mediaBudget: "1000",
    notes: "",
    paymentMethod: "",
  };

  it("mantém receita própria, mídia e adicional independentes", () => {
    const charge = chargeSchema.parse(baseCharge);
    expect(charge).toMatchObject({ additionalFee: 50, companyRevenue: 500, mediaBudget: 1000 });
    expect(charge.companyRevenue + charge.additionalFee).toBe(550);
  });

  it("conta o adicional como receita só quando ele é declarado como tal", () => {
    const base = { additional_fee: 50, company_revenue: 500 };
    // Sem declaração vale o default da coluna: receita própria, que é o comportamento
    // que o dashboard já praticava antes da ADR-0018.
    expect(ownRevenue(base)).toBe(550);
    expect(ownRevenue({ ...base, additional_fee_is_revenue: true })).toBe(550);
    // Repasse acompanha a verba de mídia e nunca compõe faturamento (ADR-0001).
    expect(ownRevenue({ ...base, additional_fee_is_revenue: false })).toBe(500);
  });

  it("assume receita própria quando o formulário não declara a natureza do adicional", () => {
    expect(chargeSchema.parse(baseCharge).additionalFeeIsRevenue).toBe(true);
    expect(
      chargeSchema.parse({ ...baseCharge, additionalFeeIsRevenue: "passthrough" })
        .additionalFeeIsRevenue,
    ).toBe(false);
  });

  it("rejeita cobrança zerada", () => {
    expect(
      chargeSchema.safeParse({
        ...baseCharge,
        additionalFee: 0,
        companyRevenue: 0,
        mediaBudget: 0,
      }).success,
    ).toBe(false);
  });

  it("exige forma de pagamento ao registrar cobrança já quitada", () => {
    expect(chargeSchema.safeParse({ ...baseCharge, alreadyPaid: true }).success).toBe(false);
    expect(
      chargeSchema.safeParse({ ...baseCharge, alreadyPaid: true, paymentMethod: "Pix" }).success,
    ).toBe(true);
  });

  it("aceita ciclo promocional gratuito com quantidade de ciclos", () => {
    const free = clientServiceSchema.safeParse({
      additionalFee: 0,
      adjustmentIntervalMonths: "",
      adjustmentRate: "",
      billingType: "monthly",
      description: "",
      discountType: "none",
      discountValue: 0,
      installmentCount: 1,
      listPrice: 1000,
      mediaBudget: 0,
      name: "Gestão de tráfego",
      nextDueDate: "2026-08-05",
      notes: "",
      promotionalCycles: "4",
      promotionalPrice: "0",
      serviceId: "",
      startDate: "2025-12-01",
    });

    expect(free.success).toBe(true);
    expect(free.data).toMatchObject({ promotionalCycles: 4, promotionalPrice: 0 });
  });

  it("normaliza domínio e classifica alertas de vencimento", () => {
    const domain = domainSchema.parse({
      autoRenew: false,
      clientId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      cost: "",
      domain: "HTTPS://EXEMPLO.COM.BR/pagina",
      expiresOn: "2026-08-07",
      notes: "",
      paymentResponsibility: "Fate Light",
      registrar: "",
    });
    expect(domain.domain).toBe("exemplo.com.br");
    expect(expiryLabel("2026-07-30", "2026-07-31").label).toBe("Vencido");
    expect(expiryLabel("2026-08-07", "2026-07-31").label).toBe("Vence em até 7 dias");
    expect(expiryLabel("2026-08-30", "2026-07-31").label).toBe("Vence em até 30 dias");
  });

  it("escreve percentual com vírgula decimal", () => {
    expect(formatPercent(5.5)).toBe("5,5%");
    expect(formatPercent("10.00")).toBe("10%");
    expect(formatPercent(null)).toBe("");
  });

  it("calcula datas e moeda para o dashboard", () => {
    expect(addDays("2026-07-31", 7)).toBe("2026-08-07");
    expect(monthBounds(new Date("2026-07-31T12:00:00Z"))).toEqual({
      start: "2026-07-01",
      end: "2026-07-31",
    });
    expect(formatCurrency(500)).toContain("500,00");
  });

  it("limita o vencimento pendente do dashboard ao período escolhido", () => {
    const today = "2026-08-06";
    // "Este mês" cobre o mês inteiro, mas não uma cobrança de daqui a 4 meses — era
    // esse teto ausente que fazia "Receita própria pendente" somar qualquer vencimento.
    const month = dashboardPeriodBounds("month", today);
    expect(month).toEqual({ dueEnd: "2026-08-31", end: "2026-08-31", start: "2026-08-01" });
    expect("2026-12-06" >= month.start && "2026-12-06" <= month.dueEnd).toBe(false);

    // "Todo o período" não pode ter teto de vencimento, senão a mesma cobrança futura
    // ficaria de fora mesmo sem filtro de tempo nenhum selecionado.
    const all = dashboardPeriodBounds("all", today);
    expect(all.end).toBe(today);
    expect("2026-12-06" <= all.dueEnd).toBe(true);

    // Períodos de N dias olham pra trás a partir de hoje.
    expect(dashboardPeriodBounds("7d", today)).toEqual({
      dueEnd: today,
      end: today,
      start: "2026-07-31",
    });
  });

  it("usa o intervalo personalizado do dashboard só quando é válido", () => {
    const range = parseCustomRange("2026-03-10", "2026-04-02");
    expect(range).toEqual({ end: "2026-04-02", start: "2026-03-10" });
    expect(dashboardPeriodBounds("custom", "2026-08-06", range)).toEqual({
      dueEnd: "2026-04-02",
      end: "2026-04-02",
      start: "2026-03-10",
    });
    expect(parseCustomRange("2026-04-02", "2026-03-10")).toBeNull();
    expect(parseCustomRange("2026-02-30", "2026-03-10")).toBeNull();
    expect(parseCustomRange("10/03/2026", "2026-03-10")).toBeNull();
    expect(parseCustomRange(undefined, "2026-03-10")).toBeNull();
  });

  it("aceita agendas simples do diário ao anual", () => {
    const service = clientServiceSchema.parse({
      additionalFee: 0,
      adjustmentIntervalMonths: "",
      adjustmentRate: "",
      billingType: "semiannual",
      description: "",
      discountType: "none",
      discountValue: 0,
      installmentCount: 1,
      listPrice: 500,
      mediaBudget: 0,
      name: "Manutenção",
      nextDueDate: "2027-02-03",
      notes: "",
      promotionalCycles: "",
      promotionalPrice: "",
      serviceId: "",
      startDate: "2026-08-03",
    });

    expect(service.billingType).toBe("semiannual");
    expect(billingFrequencyLabel(service.billingType)).toBe("A cada 6 meses");
  });

  it("avança todas as cadências sem deslocar fim de mês", () => {
    expect(addBillingPeriod("2026-08-03", "daily")).toBe("2026-08-04");
    expect(addBillingPeriod("2026-08-03", "weekly", 2)).toBe("2026-08-17");
    expect(addBillingPeriod("2026-08-03", "biweekly")).toBe("2026-08-17");
    expect(addBillingPeriod("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(addBillingPeriod("2024-01-31", "monthly")).toBe("2024-02-29");
    expect(addBillingPeriod("2026-01-31", "quarterly")).toBe("2026-04-30");
    expect(addBillingPeriod("2026-01-31", "annual")).toBe("2027-01-31");
    expect(billingFrequencyLabel("custom")).toBe("Personalizada");
  });

  it("trata datas civis e datas inválidas sem trocar o dia", () => {
    expect(formatDatePtBr(null)).toBe("Data não informada");
    expect(formatDatePtBr("2026-08-27")).toBe("27/08/2026");
    expect(formatDatePtBr("texto")).toBe("texto");
    expect(parseDatePtBr("27/08/2026")).toBe("2026-08-27");
    expect(parseDatePtBr("31/02/2026")).toBeNull();
    expect(parseDatePtBr("2026-08-27")).toBeNull();
    expect(formatDateTimePtBr("inválida")).toBe("inválida");
    expect(formatDateTimePtBr("2026-08-27T12:00:00Z")).toContain("27/08/2026");
  });

  it("calcula hoje no fuso do workspace, não no UTC do servidor", () => {
    const instant = new Date("2026-08-28T01:30:00.000Z");
    expect(isoDateInTimeZone("America/Sao_Paulo", instant)).toBe("2026-08-27");
    expect(isoDateInTimeZone("Asia/Tokyo", instant)).toBe("2026-08-28");
  });

  it("conta dias corridos entre datas civis, nos dois sentidos", () => {
    expect(daysBetween("2026-10-04", "2026-10-08")).toBe(4);
    expect(daysBetween("2026-10-08", "2026-10-04")).toBe(-4);
    expect(daysBetween("2026-02-28", "2026-03-01")).toBe(1);
    expect(daysBetween("2026-10-08", "2026-10-08")).toBe(0);
  });

  it("reconhece hosts e traduz falhas conhecidas do banco", () => {
    expect(looksLikeHost("cliente.example.com")).toBe(true);
    expect(looksLikeHost("sem dominio")).toBe(false);
    expect(looksLikeHost(null)).toBe(false);
    expect(databaseErrorMessage({ message: "discount exceeds list price" })).toContain("desconto");
    expect(
      databaseErrorMessage({ message: "installment count exceeds divisible amount" }),
    ).toContain("dividir");
    expect(databaseErrorMessage({ message: "catalog service is not available" })).toContain(
      "catálogo",
    );
    expect(databaseErrorMessage({ message: "active workspace owner required" })).toContain(
      "sessão",
    );
    expect(databaseErrorMessage({ message: "charges_values_check" })).toContain("negativos");
    expect(databaseErrorMessage({ message: "client_services_promotion_check" })).toContain(
      "promoção",
    );
    expect(databaseErrorMessage({ message: "client_services_price_policy_check" })).toContain(
      "desconto",
    );
    expect(databaseErrorMessage({ code: "23505" })).toContain("Já existe");
    expect(databaseErrorMessage({ code: "23503" })).toContain("vinculados");
    expect(databaseErrorMessage(null)).toContain("Não foi possível");
  });
});
