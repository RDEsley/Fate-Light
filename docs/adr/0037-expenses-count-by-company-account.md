# ADR-0037 — Despesas contam pela conta de onde o dinheiro saiu

Status: aceita em 2026-12-09.
Substitui em parte: [ADR-0036](0036-expense-scope-and-automatic-payment.md) (o que entra no
resultado). Complementa: [ADR-0035](0035-cash-forecast-is-not-a-posting.md).

## Contexto

A ADR-0036 tirou do resultado gerencial toda despesa pessoal ou de repasse. Na prática, quem usa o
sistema registra essas despesas justamente porque elas saíram da conta da empresa: uma assinatura
pessoal paga no cartão da empresa reduz o caixa dela como qualquer outro custo. Deixá-las de fora
fazia o painel mostrar um resultado maior do que o dinheiro que sobrou, e a tentativa de exibir
essas saídas numa faixa separada dividia a mesma informação em dois números.

## Decisão

- A natureza (`expense_scope`: empresa, pessoal, repasse) passa a ser **informativa**. Ela continua
  nos filtros, nos detalhes e na legenda do painel, mas não decide o que entra no resultado.
- O que decide é `paid_by_company`, "saiu da conta da empresa", ligado por padrão em toda despesa.
  Despesas pagas, resultado gerencial, gráfico mensal e previsão de caixa somam só o que saiu da
  conta da empresa.
- Custo da empresa sempre saiu da conta dela. Pessoal e repasse podem ser marcados como pagos por
  fora (dinheiro próprio ou de outra pessoa): ficam na lista e nos alertas, fora do resultado.
- A marca vale para a série inteira, inclusive as ocorrências já pagas.
- O cartão "Despesas pagas" mostra quanto do total é pessoal e quanto é repasse.

## Consequências

- O resultado do painel passa a ser o que sobrou na conta da empresa no período.
- Repasse que a empresa paga e depois recebe de volta aparece como saída; o reembolso ainda não é
  registrado no sistema. Até existir esse registro, quem preferir pode marcar o repasse como pago
  por fora.
- Despesas que já existiam ficam como saídas da conta da empresa, exceto as pessoais marcadas antes
  como pagas por fora.
