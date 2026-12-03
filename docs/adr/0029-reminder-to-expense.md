# ADR-0029 — Lembrete que vira despesa

Status: aceita em 2026-12-02.
Complementa: [ADR-0010](0010-operational-records-and-audit.md) e
[ADR-0028](0028-billing-continuity-and-settled-records.md).

## Contexto

Contas a pagar ("Fatura Nubank", "Recarga") eram cadastradas como lembretes, às vezes com o valor
escrito na observação. Assim elas ficavam fora de Despesas, do caixa e do painel. A primeira ideia
foi liberar a conversão só para lembretes com cliente, mas ser despesa depende de haver valor a
pagar, não de haver cliente; condicionar ao cliente levaria a cadastrar a própria empresa como
cliente, distorcendo contagens, listas e lembretes de WhatsApp.

## Decisão

- Todo lembrete aberto oferece **Transformar em despesa**, com ou sem cliente.
- A conversão usa o **mesmo formulário de despesa** do cadastro comum, preenchido com título, data,
  cliente e observação do lembrete; o usuário completa valor e categoria. As regras são as mesmas
  (schema, data futura, empresa do cliente, recorrência só mensal para despesa fixa).
- `convert_manual_alert_to_expense` cria a despesa por `create_expense_with_recurrence` e remove o
  lembrete na mesma transação: não sobram os dois, não some nenhum e um segundo envio encontra o
  lembrete já removido.
- Lembrete do assistente ligado a uma cobrança (`charge_id`) não é conta a pagar e não converte.
- Lembrete mensal sugere despesa recorrente; outras repetições são avisadas como perdidas, porque
  despesa só repete todo mês.

## Consequências

- A despesa convertida aparece em Despesas, no painel e na central de alertas com o botão Pagar.
- O lembrete original deixa de existir; o histórico registra a criação da despesa.

## Verificação

pgTAP `convert_manual_alert_to_expense_test.sql`; Vitest `manual-alert-actions` e `alert-board`.

## Revisão (2026-12-03)

A conversão saiu da interface. Ter dois caminhos para a mesma despesa (criar o lembrete e
depois convertê-lo, ou criar direto em Despesas) confundia e deixava o radar com itens
duplicados. Agora a central tem um único ponto **Criar** com três opções: só um lembrete,
despesa (o mesmo formulário e a mesma ação `createExpense` de Despesas) ou cobrança (escolhe o
cliente e abre a ficha com a cobrança avulsa pronta, porque ela depende de serviço e empresa).
A função `convert_manual_alert_to_expense` foi removida do banco pela migration
`20261203170331_drop_convert_manual_alert_to_expense`, junto do teste pgTAP dela.
