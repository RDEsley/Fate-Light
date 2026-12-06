# ADR-0032 — Cobrança sem data prevista

Status: aceita em 2026-12-06.
Complementa: [ADR-0027](0027-billing-day-across-short-months.md) e
[ADR-0028](0028-billing-continuity-and-settled-records.md).

## Contexto

Alguns valores combinados só são pagos quando algo acontece. Um exemplo é a segunda parcela que o
cliente libera depois de aprovar o projeto. `charges.due_date` era obrigatório, então o usuário
inventava uma data. A cobrança passava a aparecer como vencida e entrava em atrasos, previsões do
período e lembretes do WhatsApp sem motivo.

## Decisão

- `charges.due_date` passa a aceitar nulo, que significa **sem data prevista**.
- Cobrança paga sempre tem vencimento (`charges_paid_due_date_check`). Na quitação,
  `settle_charge_and_schedule_next` usa o dia do pagamento como vencimento de quem não tinha data.
  Assim, relatórios e históricos que leem o vencimento continuam completos, e a cobrança não
  aparece como paga com atraso.
- Ciclo de serviço recorrente sempre tem data, porque é dela que a agenda calcula o próximo ciclo.
  O gatilho `charges_guard_undated` recusa vencimento nulo quando o serviço não é de venda única.
  Cobranças avulsas e cobranças de venda única, inclusive parcelas, podem ficar sem data.
- Sem data, a cobrança não vence: fica fora de atrasos, de "a receber no período" do painel e dos
  lembretes do WhatsApp. Ela entra:
  - em Alertas, no grupo "Sem data prevista", até ser paga ou ganhar data;
  - no "A vencer" do topo de Cobranças;
  - no filtro "Sem data" de Cobranças;
  - como candidata na conciliação de extrato, com qualquer data de lançamento.
- Na interface, o vencimento tem a opção "Sem data prevista", que desliga o campo de data sem
  escondê-lo. A opção aparece na criação e na edição, exceto em ciclo recorrente. "Já paga" não
  combina com "sem data": a data do pagamento vem do vencimento.

## Consequências

- Toda leitura de `due_date` de cobrança precisa tratar nulo. Em SQL, as comparações já descartam
  nulo; no TypeScript, o tipo gerado obriga o tratamento.
- Redividir as parcelas de um serviço (`set_client_service_installments`) recria as pendentes com
  datas mensais. Uma parcela sem data volta a ter data nesse caso.

## Alternativas consideradas

- *Data fictícia distante*: rejeitada. Distorce previsões e esconde a pendência.
- *Coluna booleana "sem data" com a data mantida*: rejeitada. Duas fontes para a mesma informação
  e risco de a data velha voltar a valer.

## Verificação

pgTAP `charges_without_due_date_test.sql`; Vitest de alertas, resumo de Cobranças, conciliação,
linha e edição da cobrança.
