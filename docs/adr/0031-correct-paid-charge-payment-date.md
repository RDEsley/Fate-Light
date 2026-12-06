# ADR-0031 — Correção da data de pagamento de cobrança e despesa pagas

Status: aceita em 2026-12-06.
Complementa: [ADR-0023](0023-payment-date-on-settlement.md),
[ADR-0028](0028-billing-continuity-and-settled-records.md) e
[ADR-0030](0030-extra-received-on-settlement.md).

## Contexto

A ADR-0028 tornou imutável, pela API, tudo o que já foi liquidado. Isso inclui a data do
pagamento. Quem errava o dia na baixa tinha um só caminho: excluir a cobrança paga (ADR-0019) e
lançá-la de novo. Com isso perdia o comprovante, a nota fiscal e o vínculo com o ciclo do serviço,
e a receita podia cair no mês errado até a correção.

## Decisão

- A RPC `public.correct_charge_payment_date(p_charge_id, p_paid_on)` (`security definer`,
  `search_path` vazio) corrige **só** `paid_at` de uma cobrança `paid` do workspace do dono ativo.
  A autorização acontece antes da trava da linha.
- A data segue as regras da baixa (ADR-0023): é obrigatória, nunca fica no futuro e é gravada ao
  meio-dia UTC.
- Valor, forma de pagamento, vencimento, situação e agenda do serviço não mudam. O gatilho da
  ADR-0028 continua recusando qualquer escrita direta em cobrança paga.
- O valor adicional recebido junto (ADR-0030) acompanha a nova data (`paid_at` e `due_date`),
  desde que ainda esteja na data antiga.
- Na interface, a correção fica recolhida nos detalhes da cobrança paga ("Corrigir data do
  pagamento"), em Cobranças e na ficha do cliente.
- Despesas pagas ganham a RPC equivalente `public.correct_expense_payment_date(p_expense_id,
  p_paid_on)`, com as mesmas regras. Só `paid_at` muda: valor, vencimento, forma de pagamento e
  série mensal ficam como estão. A correção fica nos detalhes da despesa paga, em Despesas.

## Consequências

- Os totais por período (painel, Cobranças, Despesas, histórico) passam a refletir o dia
  corrigido.
- A correção não deixa um registro próprio no histórico de atividades: o registro mostra só a
  data atual.

## Alternativas consideradas

- *Liberar `paid_at` no gatilho da ADR-0028*: rejeitada. Qualquer escrita da API poderia mudar
  a data, sem a validação de data futura num só lugar.
- *Excluir e relançar*: é o processo que esta decisão elimina.

## Verificação

pgTAP `correct_paid_charge_payment_date_test.sql` e `correct_paid_expense_payment_date_test.sql`;
Vitest das ações `correctChargePaymentDate` e `correctExpensePaymentDate`.
