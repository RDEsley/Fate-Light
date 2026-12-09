# ADR-0036 — Natureza da despesa e pagamento automático

Status: aceita em 2026-12-07. O que entra no resultado foi substituído pela
[ADR-0037](0037-expenses-count-by-company-account.md).
Complementa: [ADR-0001](0001-financial-natures.md), [ADR-0006](0006-dates-and-timezone.md),
[ADR-0028](0028-billing-continuity-and-settled-records.md) e
[ADR-0035](0035-cash-forecast-is-not-a-posting.md).

## Contexto

Quem administra a empresa quer controlar no mesmo lugar as contas pessoais e as que paga por outra
pessoa (um consórcio no próprio nome, reembolsado por um terceiro). Lançadas como despesa comum,
elas reduziam o resultado gerencial. E contas em débito automático ficavam como vencidas até
alguém dar a baixa à mão.

## Decisão

- Toda despesa tem uma **natureza**: `company` (padrão), `personal` ou `third_party`. Só `company`
  entra em despesas pagas, resultado gerencial, gráfico mensal e previsão de caixa. Listas,
  totais a pagar, agenda e alertas continuam mostrando todas: o prazo existe de quem quer que seja
  o custo.
- `third_party` exige o nome de **quem reembolsa**. O reembolso não gera receita nem lançamento
  automático.
- Uma despesa pode ser marcada com **pagamento automático**. O agendador diário (9h de Brasília)
  chama `settle_due_auto_expenses`, exclusiva da chave secreta, que dá baixa no que venceu até o
  dia civil do workspace, com o vencimento como data do pagamento, a forma "Débito automático" e um
  evento no histórico.
- A ocorrência seguinte de uma série mensal herda natureza, pagador e pagamento automático.
- Uma despesa `personal` pode ser marcada como **paga pela conta da empresa**
  (`paid_by_company`). Ela continua fora de despesas pagas e do resultado gerencial, mas o painel
  mostra a soma do período como "retiradas pessoais" e a sobra depois delas. A marca vale para a
  série inteira, inclusive as ocorrências já pagas, e pode ser ligada ou desligada a qualquer
  momento.

## Consequências

- O sistema não consulta o banco: se o débito for recusado, quem usa precisa corrigir o lançamento
  (excluir a despesa paga, conforme a ADR-0019).
- Uma série automática muito atrasada é quitada uma ocorrência por execução.
- A baixa depende de `CRON_SECRET` e da chave secreta configuradas no ambiente, como os lembretes.
- A natureza é editada enquanto a despesa está pendente. Despesas já pagas ficam como custo da
  empresa, que era o comportamento anterior.
