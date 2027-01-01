import { StatusToast } from "@/components/ui/toaster";

const messages: Record<string, string> = {
  cancelled: "Cobrança cancelada com o motivo registrado no histórico.",
  "cancelled-next-scheduled":
    "Cobrança cancelada. A cobrança do próximo ciclo do serviço já foi criada.",
  "cancel-invalid": "Escolha o motivo e escreva ao menos uma frase para cancelar.",
  created: "Cadastro salvo com sucesso.",
  "created-paid": "Cobrança registrada como já paga.",
  "charge-created": "Cobrança criada na ficha do cliente.",
  "charge-updated": "Cobrança atualizada.",
  deleted: "Registro excluído com segurança.",
  "delete-blocked": "Este registro possui histórico confirmado ou ainda precisa ser encerrado.",
  "delete-error": "Não foi possível excluir este registro.",
  error: "Não foi possível concluir a operação.",
  "installments-deleted": "Parcelas pendentes excluídas. As já pagas continuam no histórico.",
  "installments-deleted-service":
    "Parcelas excluídas. Como nenhuma tinha sido paga, o serviço também saiu da ficha.",
  "installments-documents-attached":
    "Uma das parcelas pendentes tem anexo. Remova o anexo antes de excluir as parcelas.",
  invalid: "Revise os campos informados.",
  "delay-recorded": "Motivo do atraso registrado no histórico.",
  paid: "Pagamento registrado. Se era um ciclo de serviço recorrente, o próximo já está agendado.",
  "payment-date-invalid": "A data do pagamento não pode estar no futuro.",
  "payment-date-corrected":
    "Data do pagamento corrigida. Os totais do período já consideram o novo dia.",
  "paid-deleted":
    "Registro pago excluído. A receita ou o custo saiu da visão geral e as notas fiscais anexadas foram removidas.",
  "paid-deleted-storage-pending":
    "Registro excluído, mas um anexo privado ficou pendente de limpeza. Os totais já estão corretos.",
  "expense-next-scheduled":
    "Despesa marcada como paga e próxima ocorrência criada automaticamente.",
  "charge-already-settled": "Esta cobrança já estava recebida. Nada foi alterado.",
  "expense-already-settled": "Esta despesa já estava paga. Nenhuma nova ocorrência foi criada.",
  "expense-updated": "Despesa atualizada.",
  "expense-paid-by-company":
    "Despesa marcada como saída da conta da empresa: entra no resultado do painel.",
  "expense-paid-personally":
    "Despesa marcada como paga por fora: fica fora do resultado do painel.",
  "expense-not-recurring": "Esta despesa não faz parte de uma série que se repete.",
  "expense-recurrence-stopped":
    "Recorrência encerrada. Novas ocorrências deixam de ser criadas automaticamente.",
  "service-activated": "Serviço reativado no catálogo.",
  "service-created": "Serviço criado no catálogo.",
  "service-deleted": "Serviço removido do catálogo.",
  "service-delete-blocked":
    "Este serviço está em uso por algum cliente. Use “Desvincular e excluir” para tirá-lo do catálogo sem apagar o trabalho já feito.",
  "service-documents-attached":
    "Este serviço possui notas fiscais anexadas. Remova os anexos nas cobranças pagas antes de excluir o histórico.",
  "service-detached":
    "Serviço removido do catálogo. Os clientes que já o usavam seguem com o serviço ativo.",
  "service-ended": "Serviço encerrado. As cobranças já criadas continuam no histórico.",
  "service-inactivated": "Serviço inativado sem perder o histórico.",
  "service-paused": "Serviço pausado. Ele não gera cobranças nem alertas até você retomar.",
  "service-resumed":
    "Serviço retomado. Sem cobrança pendente, a do próximo ciclo a partir de hoje já foi criada.",
  "service-settled": "Pendências do serviço marcadas como pagas.",
  "service-updated": "Serviço atualizado.",
  "service-error": "Não foi possível salvar o serviço.",
  "service-invalid": "Revise os dados do serviço.",
  "domain-cancelled": "Domínio fora do radar. Ele continua na lista como cancelado.",
  "domain-deleted": "Domínio removido do acompanhamento.",
  "domain-reactivated": "Domínio de volta ao acompanhamento.",
  "domain-renewed": "Renovação registrada: o vencimento e os alertas acompanham a nova data.",
  "domain-renewed-with-expense":
    "Renovação registrada e lançada em Despesas como paga hoje, na categoria Domínios.",
  "domain-renewed-expense-failed":
    "Renovação registrada, mas a despesa não foi lançada. Cadastre-a em Despesas.",
  "domain-renew-stale":
    "Este domínio já tinha mudado de vencimento ou deixou de ser acompanhado. Nada foi alterado.",
  "domain-expense-exists": "Esta renovação já tem uma despesa. Ela está aberta abaixo.",
  "product-created": "Produto cadastrado. Registre o recebimento quando o dinheiro cair.",
  "product-updated": "Produto atualizado.",
  "product-status": "Situação do produto atualizada.",
  "product-delete-blocked":
    "Este produto já tem receita registrada. Encerre-o para manter o histórico.",
  "product-revenue": "Recebimento registrado. Ele já está no painel e no extrato.",
  "product-skipped": "Mês marcado como sem receita. O lembrete dele não aparece mais.",
  "product-nothing-selected": "Marque ao menos um registro da lista.",
  "product-costs-linked": "Registros vinculados ao produto.",
  "product-costs-unlinked": "Registros tirados do produto. Eles continuam nas listas de origem.",
  "product-moved": "Lançamentos trazidos para o produto. Valores e datas não mudaram.",
  "product-move-error":
    "Algo mudou desde a conferência e nada foi movido. Confira a lista de novo.",
  "balance-checked":
    "Saldo conferido. A diferença foi registrada como ajuste, sem mudar o resultado.",
  "debt-created": "Dívida cadastrada.",
  "debt-created-stale":
    "Dívida cadastrada, mas a despesa da parcela não foi criada. Crie pela dívida.",
  "debt-deleted": "Dívida excluída. As despesas dela continuam em Despesas.",
  "debt-expense-created": "Despesa criada. Ela abate a dívida quando for paga.",
  "debt-updated": "Dívida atualizada.",
  "destination-activated": "Destino ativado.",
  "destination-blocked": "Retire o dinheiro guardado antes de desativar este destino.",
  "destination-deactivated": "Destino desativado. Ele não entra mais nas sugestões.",
  "destination-updated": "Destino atualizado.",
  "goal-created": "Objetivo criado.",
  "money-saved": "Dinheiro guardado. O saldo da conta não muda.",
  "money-separated": "Dinheiro separado. Nenhuma conta foi paga: pague cada uma pela lista.",
  "money-withdrawn": "Dinheiro retirado. Ele voltou a ficar disponível.",
  "plan-updated": "Ajustes do planejamento salvos.",
  "separation-blocked": "Não dá para desfazer: houve movimento depois nos mesmos destinos.",
  "separation-blocked-balance": "Não dá para desfazer: o valor já não está disponível.",
  "separation-undone": "Separação desfeita.",
  "third-party-released": "Dinheiro de clientes baixado do saldo.",
  "suggestion-dismissed": "Sugestão dispensada. Ela não aparece de novo.",
  "domain-updated": "Domínio atualizado.",
  "invoice-deleted": "Nota fiscal removida com segurança.",
  "invoice-deleted-storage-pending":
    "Nota fiscal removida. O arquivo privado ficou pendente de limpeza técnica.",
  "proof-deleted-storage-pending":
    "Comprovante removido. O arquivo privado ficou pendente de limpeza técnica.",
  "invoice-error": "Não foi possível concluir a operação com a nota fiscal.",
  "invoice-invalid": "Escolha uma nota fiscal válida em PDF, JPEG, PNG ou WebP.",
  "invoice-too-large": "A nota fiscal ultrapassa o limite de 4 MB.",
  "invoice-unavailable": "Anexe a nota fiscal somente depois de marcar a conta como paga.",
  "invoice-uploaded": "Nota fiscal anexada e protegida no armazenamento privado.",
  "expense-paid-invoice": "Despesa paga e nota fiscal anexada.",
  "expense-payment-source-invalid":
    "Revise de onde saiu o dinheiro: no pagamento dividido, a parte da empresa fica entre zero e o valor, e empréstimo ou outra pessoa pedem o nome.",
  "expense-paid-invoice-error":
    "Despesa paga, mas a nota fiscal não foi anexada. Anexe de novo nos detalhes da despesa.",
  "paid-proof": "Cobrança recebida e comprovante anexado.",
  "paid-extra":
    "Pagamento registrado com o valor adicional, lançado à parte e vinculado à cobrança.",
  "extra-invalid": "Revise o valor adicional e a descrição. Nada foi recebido.",
  "paid-proof-error":
    "Cobrança recebida, mas o comprovante não foi anexado. Anexe de novo na própria cobrança.",
  "proof-deleted": "Comprovante removido com segurança.",
  "proof-error": "Não foi possível concluir a operação com o comprovante.",
  "proof-invalid": "Escolha um comprovante válido em PDF, JPEG, PNG ou WebP.",
  "proof-too-large": "O comprovante ultrapassa o limite de 4 MB.",
  "proof-unavailable": "Anexe o comprovante somente depois de marcar a cobrança como paga.",
  "proof-uploaded": "Comprovante anexado e protegido no armazenamento privado.",
  reconciled: "Baixas do extrato registradas. Os próximos ciclos dos serviços já estão agendados.",
  "reconciled-partial":
    "Parte das baixas foi registrada. As demais mudaram desde a leitura do extrato: leia o arquivo de novo para conferir.",
  "reconcile-error":
    "Nenhuma baixa foi registrada: as cobranças mudaram desde a leitura do extrato. Leia o arquivo de novo.",
  "reconcile-invalid": "As baixas enviadas não puderam ser conferidas. Nada foi registrado.",
};

export function MvpStatusMessage({
  action,
  status,
}: {
  /** Próximo passo oferecido no aviso, como "Separar este dinheiro". */
  action?: { href: string; label: string };
  status?: string;
}) {
  const message = status ? messages[status] : undefined;
  if (!message) return null;
  // A cobrança foi recebida; só o anexo falhou. Não é um erro da operação principal.
  const tone =
    status === "paid-proof-error" ||
    status === "expense-paid-invoice-error" ||
    status === "domain-renewed-expense-failed"
      ? "warning"
      : status?.includes("error") ||
          status?.includes("invalid") ||
          status?.includes("too-large") ||
          status?.includes("unavailable")
        ? "error"
        : status?.includes("blocked") ||
            status?.includes("already-settled") ||
            status?.includes("stale") ||
            status?.includes("storage-pending") ||
            status === "reconciled-partial"
          ? "warning"
          : "success";
  return <StatusToast action={action} message={message} tone={tone} />;
}
