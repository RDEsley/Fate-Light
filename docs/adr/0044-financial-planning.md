# ADR-0044 — Planejamento do dinheiro

Status: aceita em 2027-01-01.
Relacionadas: [ADR-0001](0001-financial-natures.md),
[ADR-0005](0005-money-and-rounding.md),
[ADR-0018](0018-additional-fee-nature.md),
[ADR-0035](0035-cash-forecast-is-not-a-posting.md),
[ADR-0037](0037-expenses-count-by-company-account.md),
[ADR-0041](0041-platform-admin-and-payment-source.md).

## Contexto

O painel mostra o que aconteceu e o extrato mostra de onde veio. Faltava responder "tenho este
dinheiro, o que faço com ele?": quanto é de fato da empresa, quanto já tem destino e em que ordem
usar o resto. O sistema não se conecta a bancos.

## Decisão

### Saldo

- O usuário informa o saldo e a data (`balance_checks`). Depois disso, `financial_position` estima o
  saldo somando o que foi recebido e subtraindo o que a empresa pagou. Uma nova conferência registra
  a diferença como ajuste; ela não é receita nem despesa.
- Lançamentos do próprio dia já registrados na conferência fazem parte do valor informado. Um
  lançamento feito depois com data anterior à conferência também é tratado como já incluído.
- Verba de mídia e repasse recebidos contam no saldo e nunca no disponível. Quando são usados, o
  usuário dá baixa (`third_party_releases`), e o valor sai dos dois lados.
- Disponível = saldo − dinheiro de terceiros − o que já está separado.

### Destinos

- Separar é mover dinheiro entre destinos. Não cria despesa nem receita, não muda o resultado e não
  aparece no extrato.
- O saldo do destino só muda por funções do banco, que travam o plano do workspace. Um `check`
  impede saldo negativo, e o identificador do envio impede gravar a mesma separação duas vezes.
- Uma despesa paga usa primeiro o que há em "Contas e dívidas" e depois em "Gasto mensal". Sem isso,
  a mesma conta sairia do saldo e continuaria separada. Reabrir ou excluir a despesa devolve o valor.
- Uma separação pode ser desfeita enquanto nenhum movimento posterior tocar os mesmos destinos.

### Dívidas

- A parcela é uma despesa com `debt_id`. Pagá-la desconta os juros do mês, uma vez por mês, e o
  resto reduz o saldo devedor. Não há um segundo lançamento.

### Recomendação

Regras fixas em funções puras, em centavos inteiros. A ordem é: contas vencidas e dos próximos 30
dias; gasto mensal ainda não registrado como conta; reserva de um mês; pagamento extra de dívida
cara; reserva até a meta; objetivos e investimentos; livre.

| Parâmetro                                    | Cauteloso | Equilibrado | Crescimento |
| -------------------------------------------- | --------- | ----------- | ----------- |
| Do que resta, para dívida cara               | 60%       | 80%         | 100%        |
| Do que resta, para a reserva                 | 80%       | 60%         | 40%         |
| Do que resta, para objetivos e investimentos | 30%       | 50%         | 70%         |
| Meta da reserva, receita estável             | 6 meses   | 4 meses     | 3 meses     |
| Meta da reserva, receita variável            | 12 meses  | 8 meses     | 6 meses     |

- Dívida cara: juros de 2% ao mês ou mais. Com uma delas em aberto, não se sugere investir.
- Gasto mensal: mediana dos últimos seis meses completos, separada entre empresa e pessoal, com
  correção manual. Com menos de três meses, a tela avisa que a estimativa é fraca.
- Receita variável: o mês fraco (primeiro quartil) fica 30% ou mais abaixo do mês típico. A reserva
  mínima passa a cobrir também o que falta em um mês fraco.
- Se o dinheiro não cobre as contas, nada vai para os demais destinos.
- Ao editar um destino, ele fica travado. A diferença sai primeiro do "Livre" e dos destinos menos
  prioritários, e por último das contas.

Os números ficam em `src/features/planning/rules.ts`. A tela não indica produtos, bancos nem ativos
e informa que não é consultoria financeira.

## Consequências

- O disponível depende de um saldo informado. A tela pede nova conferência depois de 30 dias.
- Nada é pago nem transferido por aqui: as contas continuam sendo baixadas uma a uma.
- A gravação de uma despesa paga passa a tocar o plano na mesma transação.

## Alternativas consideradas

- Guardar como despesa: reduziria o resultado sem que houvesse gasto.
- Calcular o saldo por todo o histórico: dependeria de o passado estar completo no sistema.
- Divisão por percentuais fixos, como 50/30/20: ignora contas vencidas e receita variável.

## Verificação

pgTAP `financial_planning_test.sql`; Vitest `planning.test.ts`.
