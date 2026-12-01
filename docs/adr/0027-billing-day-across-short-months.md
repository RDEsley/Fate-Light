# ADR-0027 — Dia da série em cobranças e despesas recorrentes

Status: aceita em 2026-12-01.
Complementa: [ADR-0006](0006-dates-and-timezone.md), [ADR-0007](0007-recurrence-and-idempotency.md) e
[ADR-0022](0022-editable-pending-charges-and-service-cycle-sync.md).

## Contexto

O próximo vencimento era contado a partir do último. Uma cobrança do dia 31 ia para 28 de fevereiro
e, dali em diante, ficava no dia 28. O mesmo acontecia com despesas mensais. O ADR-0006 manda usar o
último dia válido **quando o mês não contém o dia**, o que pressupõe voltar ao dia original depois.

## Decisão

- `charges.billing_day` e `expenses.billing_day` guardam o dia do mês da série. Um gatilho preenche a
  coluna e `authenticated` não tem grant para gravá-la.
- As duas funções de baixa calculam o próximo vencimento com `private.next_billing_date` de três
  argumentos: o dia da série, ou o último dia do mês que não o tem.
- Ao inserir, uma ocorrência que cai no último dia do mês herda o dia da ocorrência anterior do mesmo
  serviço ou da mesma série de despesas, se ele for maior. Isso cobre também o ciclo reposto ao
  salvar o serviço.
- Remarcar o vencimento, pela cobrança ou pelo serviço, recomeça a série na data informada. Salvar
  sem mudar a data não altera a série.
- Frequências diária, semanal e quinzenal não usam o dia.

## Consequências

- Nenhum vencimento existente é alterado: o dia inicial é o do vencimento atual. Uma série que já
  tinha derivado fica onde está até ser remarcada.
- O contrato de despesa mensal muda: 31/01, 28/02 e 31/03, e não mais 28/03.

## Alternativas consideradas

- Derivar o dia de `start_date` do serviço: o vencimento pode ter sido combinado em outro dia.
- Sempre empurrar para o último dia do mês: transformaria um vencimento real no dia 28 em dia 31.

## Verificação

pgTAP `billing_day_short_months_test.sql` e `monthly_expense_recurrence_test.sql`.
