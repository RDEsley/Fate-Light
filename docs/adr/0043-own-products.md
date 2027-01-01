# ADR-0043 — Produtos próprios

Status: aceita em 2027-01-02.
Relacionadas: [ADR-0001](0001-financial-natures.md),
[ADR-0029](0029-reminder-to-expense.md),
[ADR-0030](0030-extra-received-on-settlement.md),
[ADR-0035](0035-cash-forecast-is-not-a-posting.md),
[ADR-0039](0039-derived-report-reminder.md).

## Contexto

Uma empresa pode criar algo que rende para ela mesma: um sistema, um aplicativo, um curso. O valor
muda a cada mês e só é conhecido quando o dinheiro cai. `charges` exigia um cliente, e cadastrar a
própria empresa como cliente distorce contagens, listas e lembretes, como já dizia a ADR-0029.

## Decisão

- `own_products` guarda o produto: nome, tipo, link, situação, início, dia em que costuma pagar,
  quem paga e observações.
- A receita continua em `charges`, com `product_id` no lugar de `client_id`. Um `check` exige
  exatamente um dos dois. Painel, extrato, listas e exportação somam sem uma segunda fonte.
- Cobrança de produto só existe paga: nasce por `register_product_revenue`, sem empresa, serviço,
  verba ou repasse. O caixa usa a data do recebimento; a evolução do produto, `product_month`.
- Com dia de pagamento definido, a central lembra de registrar a receita do mês. O lembrete é
  derivado na leitura, não tem valor e some com o registro ou com "Este mês não teve receita"
  (`own_product_skips`).
- Despesas e domínios ganham `product_id`. A próxima ocorrência de uma série herda o produto por
  trigger, qualquer que seja a rotina que a cria.
- Na previsão de caixa, a receita variável aparece à parte, como faixa dos últimos meses fechados,
  e nunca entra no total.
- Quem já cadastrou a empresa como cliente pode trazer os lançamentos escolhidos para um produto,
  com conferência e confirmação. Só receitas pagas sem dinheiro de terceiros se movem; valores e
  datas não mudam. Nada é detectado ou movido sozinho.

## Consequências

- `charges.client_id` pode ser nulo. Recibo, WhatsApp, conciliação e agenda tratam só cobranças de
  clientes.
- Produto com receita não é apagado; a saída é encerrar.

## Alternativas consideradas

- Tabela separada de recebimentos: cada total, lista e exportação teria de somar duas fontes.
- Cliente marcado como "interno": toda contagem e lista precisaria lembrar de excluí-lo.

## Verificação

pgTAP `own_products_test.sql`; Vitest `own-products.test.ts`.
