# ADR-0030 — Valor adicional recebido junto de um pagamento

Status: aceita em 2026-12-04.

## Contexto

Às vezes o cliente paga mais do que a cobrança: comissão por aumento de vendas, bônus,
reembolso de um custo. Até aqui não havia como registrar isso ao receber. O caminho era criar
depois uma cobrança avulsa já paga, sem ligação com o pagamento que a originou.

Reescrever a cobrança quitada para somar o extra não serve. A ADR-0028 proíbe reescrever o
que já foi liquidado, e o valor da cobrança é o combinado, não o recebido. Misturar os dois
apaga a diferença, que é justamente o que o usuário quer enxergar.

## Decisão

- **O extra vira uma cobrança avulsa própria, já paga**, criada na mesma transação da
  quitação por `settle_charge_and_schedule_next` (parâmetros opcionais `p_extra_amount`,
  `p_extra_is_revenue` e `p_extra_description`). Ela tem o mesmo cliente, empresa/marca, data e
  forma de pagamento da cobrança quitada, e não tem serviço, então não mexe na agenda.
- **A natureza segue a do adicional (ADR-0018).** O valor vai em `additional_fee` com
  `additional_fee_is_revenue` escolhido na tela: receita própria entra no faturamento, repasse
  fica fora. Todo total que já lê cobranças pagas soma o extra pelo mesmo critério, sem regra
  nova em dashboard, ficha, histórico ou assistente.
- **Rastreabilidade.** A coluna `charges.source_charge_id` liga o extra à cobrança de origem
  (chave composta com `workspace_id`; `on delete set null` só nela). Só a função grava a coluna.
  As observações do extra registram a descrição e o vencimento da origem, e o histórico de
  atividades registra a inserção como qualquer cobrança.
- **A cobrança quitada não muda.** O extra é opcional e fica recolhido no diálogo de
  recebimento; valor vazio ou zero não cria nada.

## Alternativas consideradas

- *Somar o extra no adicional da própria cobrança*: rejeitada. Reescreve valor combinado,
  perde a diferença entre combinado e recebido e contraria a ADR-0028.
- *Tabela própria de recebimentos extras*: rejeitada por ora. Exigiria ensinar cada leitura
  financeira a somá-la, que é a inconsistência que a ADR-0018 corrigiu.

## Consequências

- A baixa em lote não oferece extra: ela recebe várias cobranças de uma vez, e um extra é
  sempre de um pagamento específico.
- Excluir corretivamente a cobrança de origem mantém o extra, que perde só o vínculo. Ele é
  dinheiro recebido e tem a sua própria exclusão corretiva.
