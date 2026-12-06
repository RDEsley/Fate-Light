# ADR-0033 — Parcelas de venda única tratadas em conjunto

Status: aceita em 2026-12-06.
Complementa: [ADR-0016](0016-owner-forced-deletion-and-client-links.md) e
[ADR-0028](0028-billing-continuity-and-settled-records.md).

## Contexto

- Quando uma venda parcelada era desfeita, o único caminho era excluir as parcelas uma a uma.
- Uma venda única que ficava sem nenhuma cobrança, por exemplo depois de excluir as parcelas,
  continuava "Ativa" na ficha. Ela não aparecia em Cobranças nem em Alertas, e não havia onde
  registrar o pagamento.

## Decisão

- `public.delete_pending_installments(p_charge_id)` parte de uma parcela pendente e exclui todas
  as pendentes do mesmo serviço de venda única com mais de uma parcela. Pagas e canceladas ficam
  como histórico. Se o serviço não tiver mais cobrança nenhuma, ele também é removido. Anexo em
  parcela pendente bloqueia a exclusão.
- Ao excluir uma parcela pendente, o diálogo de confirmação pergunta: "Só esta parcela" ou "Todas
  as parcelas pendentes".
- `public.restore_single_service_charges(p_service_id)` recria as parcelas de uma venda única
  ativa que não tem nenhuma cobrança pendente nem paga. As parcelas partem do próximo vencimento
  do serviço e seguem o mesmo rateio de `apply_service_to_client`. O cartão do serviço avisa da
  situação e oferece "Gerar as parcelas".
- As duas funções são `security definer` com `search_path` vazio e autorizam o dono ativo antes
  de travar as linhas.

## Consequências

- Excluir parcelas continua sem deixar registro. Para manter histórico, o caminho é cancelar.
- Ciclos de serviço recorrente seguem com os fluxos próprios: cancelar e "Gerar próxima cobrança".

## Verificação

pgTAP `delete_pending_installments_test.sql`; Vitest da ação `deleteOperationalRecord` com a opção
de excluir todas as parcelas e da linha da cobrança.
