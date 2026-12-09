import { StatusToast } from "@/components/ui/toaster";

const messages: Record<string, string> = {
  "alert-deleted": "Lembrete excluído.",
  "alert-not-open": "Este lembrete já foi resolvido ou excluído. Nada foi alterado.",
  "alert-repeated": "Lembrete resolvido. O próximo da série já está agendado.",
  "alert-resolved": "Lembrete resolvido e retirado da lista aberta.",
  archived: "Cliente arquivado. O histórico continua guardado.",
  "client-consolidated":
    "Cliente consolidado. Serviços, cobranças, despesas e domínios agora vivem sob a nova empresa/marca.",
  "client-data-transferred":
    "Dados transferidos. Serviços, cobranças, despesas, domínios, contatos e empresas/marcas agora estão no cliente de destino.",
  "installments-deleted": "Parcelas pendentes excluídas. As já pagas continuam no histórico.",
  "installments-deleted-service":
    "Parcelas excluídas. Como nenhuma tinha sido paga, o serviço também saiu da ficha.",
  "installments-documents-attached":
    "Uma das parcelas pendentes tem anexo. Remova o anexo antes de excluir as parcelas.",
  "contact-archived": "Contato removido da ficha. O histórico de alterações continua guardado.",
  "contact-created": "Contato adicionado.",
  "contact-error": "Não foi possível salvar o contato.",
  "contact-updated": "Contato atualizado.",
  "contract-archived": "Contrato arquivado. O registro e o anexo continuam guardados.",
  "contract-created": "Contrato adicionado.",
  "contract-document-error":
    "Contrato salvo, mas o anexo não foi enviado. Edite o contrato e anexe de novo.",
  "contract-document-missing": "Não foi possível abrir o anexo deste contrato.",
  "contract-error": "Não foi possível salvar o contrato.",
  "contract-reminder-error":
    "Contrato salvo, mas o lembrete do fim não foi criado. Crie-o em Alertas.",
  "contract-updated": "Contrato atualizado.",
  created: "Cliente criado com segurança.",
  "created-with-reminder": "Cliente criado. O lembrete da observação já está em Alertas.",
  "notes-reminder-error":
    "Cliente salvo, mas o lembrete da observação não foi criado. Crie-o em Alertas.",
  "entities-error":
    "Cliente criado, mas as empresas e marcas não puderam ser salvas. Cadastre-as em Editar cliente.",
  "entities-prior-revenue-error":
    "Cliente criado, mas as empresas e marcas e o total já recebido não puderam ser salvos. Cadastre-os em Editar cliente.",
  "entity-archived": "Empresa/marca arquivada. O histórico dela continua vinculado.",
  "entity-created": "Empresa/marca criada neste cliente.",
  "entity-error": "Não foi possível salvar a empresa/marca.",
  "entity-restored": "Empresa/marca reativada.",
  "entity-updated": "Empresa/marca atualizada.",
  deleted: "Registro excluído. Os demais dados permaneceram intactos.",
  "delete-blocked":
    "Este cliente possui histórico vinculado. Arquive-o para preservar os registros.",
  "delete-error": "Não foi possível excluir este registro.",
  error: "Não foi possível concluir a operação.",
  invalid: "Revise os campos informados.",
  "prior-revenue-deleted": "Lançamento de histórico anterior removido.",
  "prior-revenue-error":
    "Cliente salvo, mas o total já recebido não pôde ser registrado. Lance-o como cobrança avulsa já paga.",
  "prior-revenue-updated": "Lançamento de histórico anterior atualizado.",
  "charge-created": "Cobrança criada neste cliente.",
  "bulk-paid": "Cobranças vencidas recebidas. Os próximos ciclos já estão agendados.",
  "bulk-partial":
    "Parte das cobranças foi recebida e outra parte não. Confira as que continuam pendentes.",
  "delay-recorded": "Motivo do atraso registrado no histórico.",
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
  "paid-proof": "Cobrança recebida e comprovante anexado.",
  "charge-already-settled": "Esta cobrança já estava recebida. Nada foi alterado.",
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
  "charge-updated": "Cobrança atualizada.",
  paid: "Pagamento registrado neste cliente.",
  "payment-date-invalid": "A data do pagamento não pode estar no futuro.",
  "payment-date-corrected":
    "Data do pagamento corrigida. Os totais do período já consideram o novo dia.",
  "paid-deleted": "Registro pago excluído. A receita saiu do histórico.",
  "paid-deleted-storage-pending":
    "Registro excluído, mas um anexo privado ficou pendente de limpeza.",
  restored: "Cliente desarquivado e de volta à operação.",
  "service-created": "Serviço aplicado e cobrança criada.",
  "service-created-entry-failed":
    "Serviço aplicado, mas a cobrança de entrada não foi criada. Lance-a como cobrança avulsa.",
  "service-created-with-entry": "Serviço aplicado, com a cobrança de entrada criada à parte.",
  "service-delete-blocked":
    "Existe cobrança paga neste serviço. Encerre-o em vez de excluir para preservar o histórico.",
  "service-ended": "Serviço encerrado.",
  "service-error": "Não foi possível salvar o serviço.",
  "service-invalid": "Revise os dados do serviço.",
  "service-paused": "Serviço pausado. Sem novas cobranças nem alertas até você retomar.",
  "service-resumed":
    "Serviço retomado. Sem cobrança pendente, a do próximo ciclo a partir de hoje já foi criada.",
  "service-charges-restored":
    "Parcelas recriadas a partir do próximo vencimento do serviço. Receba ou ajuste cada uma abaixo.",
  "service-charges-blocked": "Este serviço já tem cobrança pendente ou paga. Nada foi recriado.",
  "service-cycle-restored":
    "Cobrança do próximo ciclo criada. Ajuste a data na cobrança se precisar.",
  "service-cycle-present": "Este serviço já tem uma cobrança pendente.",
  "service-cycle-blocked":
    "A situação do cliente não permite novas cobranças. Altere a situação comercial para retomar.",
  "service-settled": "Pendências já vencidas do serviço marcadas como pagas.",
  "service-updated": "Serviço atualizado. Cobranças pendentes acompanharam o novo valor.",
  "adjustment-advanced":
    "Reajuste registrado. O próximo lembrete já está agendado. Para mudar o preço, edite o serviço.",
  "adjustment-closed":
    "Reajuste registrado e lembrete encerrado. Para mudar o preço, edite o serviço.",
  "adjustment-stale": "Este reajuste já tinha sido registrado. Nada foi alterado.",
  "status-updated": "Situação comercial atualizada.",
  updated: "Cliente atualizado.",
  "updated-with-reminder": "Cliente atualizado. O lembrete da observação já está em Alertas.",
};

export function ClientStatusMessage({ status }: { status?: string }) {
  const message = status ? messages[status] : undefined;
  // A ação principal valeu e só a parte secundária falhou (anexo, entrada): aviso, não erro.
  const proofOnlyFailed =
    status === "paid-proof-error" ||
    status === "service-created-entry-failed" ||
    status === "notes-reminder-error" ||
    status === "contract-document-error" ||
    status === "contract-reminder-error";
  const isError =
    !proofOnlyFailed &&
    (status?.includes("error") ||
      status?.includes("invalid") ||
      status?.includes("too-large") ||
      status?.includes("unavailable"));
  return message ? (
    <StatusToast
      message={message}
      tone={
        isError
          ? "error"
          : proofOnlyFailed ||
              status?.includes("blocked") ||
              status?.includes("already-settled") ||
              status?.includes("storage-pending") ||
              status === "alert-not-open" ||
              status === "adjustment-stale"
            ? "warning"
            : "success"
      }
    />
  ) : null;
}
