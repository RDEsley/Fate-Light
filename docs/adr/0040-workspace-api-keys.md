# ADR-0040 — Chaves de API por workspace

Status: aceita em 2026-12-14.
Relacionadas: [ADR-0024](0024-whatsapp-charge-reminders.md), [ADR-0038](0038-client-reports.md).

## Contexto

A fase 2 dos relatórios (ADR-0038) precisa que um agente externo envie o arquivo do relatório e
o PDF sem sessão de usuário. Até aqui, toda escrita vinha de uma pessoa logada; as únicas rotas
sem sessão eram o agendador e o webhook do WhatsApp (ADR-0024), que usam a chave secreta do
servidor e só chamam RPCs restritos a `service_role`. Uma chave de API abre a primeira escrita
de dados de cliente feita por terceiros, então formato, guarda e alcance precisam ser decididos
antes do código.

## Decisão

- Tabela `api_keys` por workspace: nome, prefixo visível (`flk_` + 8 caracteres), HMAC-SHA256 da
  chave com um pepper do ambiente (`API_KEY_PEPPER`), escopos (hoje só `reports:write`), criação,
  último uso e revogação. A chave tem o formato `flk_<prefixo>_<32 bytes em base64url>` e aparece
  uma única vez, na resposta da criação. O hash não tem grant de leitura para `authenticated`.
- HMAC com pepper em vez de SHA-256 puro: um vazamento da tabela sem o pepper não permite testar
  candidatas. Trocar o pepper invalida todas as chaves.
- A chave age em nome de quem a criou e só enquanto essa pessoa for dono ativo do workspace.
  Revogar é imediato e definitivo (gatilho impede voltar). No máximo 5 chaves ativas por
  workspace, conferido na criação.
- As rotas `/api/reports/*` usam o cliente da chave secreta, como o agendador, mas só para chamar
  quatro funções `security definer` com execute exclusivo de `service_role`. Cada função começa
  em `private.api_key_actor`, que valida o hash, aplica o limite e assume na transação a
  identidade de quem criou a chave (`request.jwt.claims`), para auditoria, `created_by` e as
  mesmas regras da tela. O workspace vem sempre da chave, nunca da requisição: o `client_id` do
  corpo é ignorado e o cliente é achado pelo `client_key` dentro do workspace.
- A importação reaproveita `import_client_report`: tudo ou nada, e relatório enviado não tem os
  textos trocados.
- O PDF é gravado no bucket privado pelo cliente do servidor (o Storage não reconhece a chave),
  num caminho `{workspace_id}/reports/{report_id}/...` que a função de registro confere sob trava
  do relatório. Se o registro falhar, o arquivo é apagado.
- Limite de 60 chamadas por hora por chave, contado em `private.api_key_usage` dentro da própria
  transação, sem serviço externo. O registro do PDF depois do upload não conta de novo.
- Erros saem como `{ code, message }` com SQLSTATE próprio traduzido pela rota (`FL401`, `FL404`,
  `FL409`, `FL422`, `FL429`), sem texto do banco; respostas com `Cache-Control: no-store`.
- O modo visitante lista chaves fictícias (nenhuma) e não cria nem revoga.

## Alternativas consideradas

- Token assinado (JWT) sem tabela: não dá para revogar uma chave sem trocar o segredo de todas, e
  o último uso não fica registrado.
- Chave por usuário do Supabase Auth (conta de serviço): exigiria uma conta e senha por agente e
  misturaria login humano com integração.
- Limite de taxa em serviço externo (Redis, firewall pago): custo e mais uma peça para operar; o
  volume é de poucas chamadas por mês por cliente.

## Verificação

- pgTAP (`report_api_test.sql`): ciclo válido e inválido, criação com hash, grants (`key_hash`,
  funções só para `service_role`), chave desconhecida, outro workspace (cliente e relatório),
  PDF fora da pasta, relatório enviado protegido, último uso, limite e revogação.
- Vitest (`report-api.test.ts`): formato da chave, HMAC, Bearer, 503 sem configuração, tradução de
  erros, importação no formato 2, PDF (tipo, bytes, tamanho, remoção quando o registro falha).
