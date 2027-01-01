# ADR-0042 — Despesas não mensais diluídas são só um modo de ver

Status: aceita em 2027-01-01.
Relacionadas: [ADR-0035](0035-cash-forecast-is-not-a-posting.md),
[ADR-0037](0037-expenses-count-by-company-account.md),
[ADR-0041](0041-platform-admin-and-payment-source.md).

## Contexto

O painel é de caixa: uma licença anual de R$ 1.200 pesa inteira no mês em que foi paga, e aquele
mês parece ruim sem que nada tenha mudado na operação.

## Decisão

- "Diluir despesas não mensais" é uma opção do painel, desligada por padrão e guardada só no
  endereço (`?spread=1`). Ligada, a tela diz que está ligada.
- Entram as despesas pagas com frequência bimestral, trimestral, semestral ou anual, pela parte
  que saiu da conta da empresa. Avulsas continuam inteiras: não há período declarado para dividir.
- O valor é dividido em centavos pelos meses cobertos, a partir do mês do vencimento. A sobra da
  divisão vai para as primeiras partes, e a soma é exatamente o que foi pago.
- Mudam "Despesas pagas", o resultado e o gráfico de meses. Extrato, previsão, baixa e qualquer
  dado gravado continuam no valor e no dia reais. Nada é lançado.

## Alternativas consideradas

- Gravar o rateio como lançamentos mensais: cria despesas que não existem e quebra a conferência
  com o banco.
- Regime de competência completo: exige competência em toda receita e despesa, o que o cadastro
  não pede hoje.

## Verificação

Vitest `dashboard-spread.test.ts`: soma exata, mês do pagamento, meses cobertos e pagamento dividido.
