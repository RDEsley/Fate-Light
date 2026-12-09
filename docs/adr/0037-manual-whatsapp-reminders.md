# ADR-0037 — Cobrança manual pelo WhatsApp

Status: aceita em 2026-12-08.
Complementa: [ADR-0024](0024-whatsapp-charge-reminders.md).

## Contexto

O envio automático pela WhatsApp Cloud API (ADR-0024) depende de a Meta liberar a conta: empresa
verificada (na prática, CNPJ), número próprio e modelos aprovados. No primeiro teste real a Meta
bloqueou o envio (erro 130497) para um portfólio sem país e sem verificação. Até isso ser
resolvido, o usuário continua precisando cobrar os clientes, e hoje redigia cada mensagem à mão.

## Decisão

- Cada cobrança pendente, com data e valor, ganha o botão **Cobrar**. Ele monta a mensagem com o
  mesmo texto dos modelos da Meta e abre `https://wa.me/<telefone>?text=…` no WhatsApp do
  usuário. Quem aperta enviar é o usuário; o sistema não envia nada.
- A imagem acompanha a mensagem: no celular pela folha de compartilhamento (imagem e legenda
  juntas); no computador ela é copiada para a área de transferência e a prévia passa a mostrar o
  passo que falta, colar com Ctrl+V na conversa, porque o link `wa.me` só leva texto.
- A imagem é a padrão do sistema, uma enviada pelo usuário ou nenhuma
  (`whatsapp_reminder_settings.message_image`). A enviada fica no bucket privado `message-images`,
  um objeto por workspace (`{workspace_id}/whatsapp-header`), com as mesmas regras de tipo, assinatura
  e tamanho da foto de perfil, e é exibida por URL assinada de 15 minutos, nunca persistida.
  `header_image_url` continua valendo só para o modelo da Meta.
- `message_footer` é a linha final opcional, em itálico do WhatsApp, como o rodapé dos modelos.
- O telefone segue a mesma prioridade da automação: o do lembrete na ficha, depois o do cadastro,
  normalizado por `normalizeWhatsAppPhone`. Sem telefone, a mensagem ainda pode ser copiada.
- `charges.reminded_at` guarda o último lembrete marcado como enviado, só para avisar "enviado
  hoje" e evitar cobrança dupla. Não tem efeito financeiro e não muda status nem histórico.
- `whatsapp_reminder_settings.support_contact` guarda o canal do comprovante citado no fim do texto.
- `reminded_at` e `support_contact` são lidos em consultas à parte, tolerantes a erro, e a
  configuração salva sem o canal se a coluna faltar: publicar o app antes da migration não derruba
  Cobranças, a ficha nem Configurações, só deixa de mostrar "enviado hoje" e o canal.
- Automação, token e modelos continuam como estavam, desligados até a Meta liberar a conta.

## Alternativas consideradas

- Automatizar o WhatsApp Web (whatsapp-web.js, Baileys, pywhatkit) ou usar API não oficial paga:
  viola os termos do WhatsApp, arrisca banir o número da empresa e exige máquina ligada com a
  sessão aberta.
- Só copiar e colar: funciona, mas exige procurar o contato a cada cobrança; o link `wa.me` já
  abre a conversa certa.

## Consequências

- Cobrar continua exigindo um clique por cliente, em troca de risco zero e custo zero.
- Ao liberar a API, a automação volta a valer sem migração de dados; o botão continua útil para
  cobranças fora da agenda.

## Verificação

- Vitest: texto da mensagem, escolha do momento, link, regra de exibição e rótulo do envio.
- pgTAP: dono registra `reminded_at`; outro workspace não; `support_contact` validado; imagem
  só no caminho do próprio workspace, invisível para outro; rodapé e escolha de imagem validados.
