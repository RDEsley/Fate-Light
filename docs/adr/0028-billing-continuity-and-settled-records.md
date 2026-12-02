# ADR-0028 — Continuidade da agenda, liquidado imutável e envios seguros

Status: aceita em 2026-12-02.
Complementa: [ADR-0007](0007-recurrence-and-idempotency.md),
[ADR-0015](0015-client-states-and-service-lifecycle-experience.md),
[ADR-0017](0017-editable-prior-revenue-entry.md),
[ADR-0022](0022-editable-pending-charges-and-service-cycle-sync.md),
[ADR-0024](0024-whatsapp-charge-reminders.md), [ADR-0026](0026-ai-assistant.md) e
[ADR-0027](0027-billing-day-across-short-months.md).

## Contexto

A auditoria técnica de dezembro de 2026 encontrou falhas que tiravam receita da agenda ou
colocavam em risco o que já foi liquidado:

- a cobrança seguinte de um serviço recorrente só nascia na quitação. Cancelar ou excluir a
  cobrança do ciclo, ou quitar com o serviço pausado e depois retomar, deixava o serviço ativo
  sem nenhuma cobrança pendente;
- quitar ciclos fora de ordem fazia o "próximo vencimento" recuar e podia duplicar um ciclo
  remarcado;
- cliente em lista negra continuava gerando ciclos e recebendo WhatsApp;
- a trava "paga não muda" existia só nas Server Actions; pelo PostgREST o dono podia reescrever
  uma cobrança paga ou quitar sem agendar o ciclo seguinte;
- o agendador do WhatsApp enviava tudo em sequência numa função de 60 s e, depois de uma queda,
  podia reenviar uma mensagem que a Meta já tinha aceitado;
- o token da Meta ficava em texto simples no banco;
- qualquer sessão aberta trocava a senha sem a senha atual.

## Decisão

1. **Criação do ciclo centralizada** em `private.insert_service_cycle` (cria se o serviço está
   ativo, é recorrente, o cliente não está em lista negra/arquivado e a data não tem cobrança
   válida) e `private.resume_service_cycle` (repõe a partir do "próximo vencimento", pulando
   datas que já tiveram cobrança e datas passadas).
2. **Cancelar** (`cancel_charge`) o ciclo atual move a agenda para o ciclo seguinte e, por padrão,
   cria a cobrança dele (D-01). O cancelado não consome promoção. Cancelar um atraso antigo, com
   ciclo posterior existente, não mexe na agenda.
3. **Pausar/retomar/encerrar** passa por `set_client_service_state`. A quitação com o serviço
   pausado avança a agenda sem criar cobrança; a retomada cria o primeiro ciclo de hoje em diante,
   sem retroativos (D-02). `restore_service_cycle` é a reposição manual, oferecida no cartão do
   serviço ativo sem pendente.
4. **Quitação fora de ordem** não recua: com cobrança posterior válida, a agenda segue na menor
   pendente posterior ou, se todas já foram pagas, depois da última.
5. **Liquidado imutável no banco**: gatilhos em `charges` e `expenses` recusam, para os papéis da
   API, quitar direto (`pending → paid`) e alterar valores, datas, situação e vínculo de serviço de
   registro pago ou cancelado. Exceção: a receita anterior ao sistema (`payment_method =
   'Histórico'`, ADR-0017). Funções `security definer` do sistema seguem responsáveis pelas
   próprias regras. Pagamento com data futura é recusado em qualquer caminho (D-03).
6. **WhatsApp**: reserva em lotes de clientes (`p_limit`), envio com concorrência limitada e prazo
   para parar de reservar; `dispatch_started_at` marca o início do envio e uma entrega marcada e
   sem resultado termina como falha não confirmada, nunca é reenviada; o status do webhook vale
   para as cobranças agrupadas; lista negra e serviço pausado não recebem lembrete (D-05).
   A execução continua diária (D-06).
7. **Token da Meta no Supabase Vault** (D-08): a tabela guarda só `secret_id`.
8. **Troca de senha sem a atual** exige prova de recuperação recente: cookie httpOnly assinado,
   emitido em `/auth/confirm` para o link de recuperação, ou `amr = recovery` com até 15 minutos
   (D-07).
9. **Retenção do assistente** não depende de uso: o agendador diário chama
   `purge_expired_agent_data`.

## Consequências

- O app depende das RPCs novas: as migrations precisam ser publicadas antes do deploy.
- Atualizar uma cobrança paga diretamente pela API passa a falhar com `42501`.
- Retomar um serviço pausado há meses cria uma única cobrança futura; atrasos do período pausado
  precisam ser lançados à mão, se existirem.
- Se a execução do WhatsApp cair depois de enviar e antes de gravar, o lembrete fica como falha
  não confirmada: preferimos perder um lembrete a cobrar duas vezes.

## Alternativas consideradas

- Gatilho que recria o ciclo a cada mudança de cobrança: efeitos implícitos difíceis de auditar.
- Retomar gerando todos os ciclos atrasados: criaria dívida em silêncio.
- Duas execuções diárias do cron: depende do plano da Vercel e só é segura com a marca de envio;
  fica como evolução.

## Verificação

pgTAP `billing_cycle_continuity_test.sql`, `whatsapp_dispatch_safety_test.sql` e os testes
existentes de quitação; Vitest das ações (`operational-lifecycle-actions`, `manual-alert-actions`,
`password-recovery-action`, `auth-confirm-route`, `whatsapp-reminders`, `whatsapp-routes`).
