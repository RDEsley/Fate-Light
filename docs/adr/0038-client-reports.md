# ADR-0038 — Relatórios de clientes

Status: aceita em 2026-12-14.
Relacionadas: [ADR-0001](0001-financial-natures.md), [ADR-0021](0021-read-only-guest-mode.md),
[ADR-0039](0039-derived-report-reminder.md), [ADR-0040](0040-workspace-api-keys.md).

## Contexto

Os relatórios mensais de resultado dos clientes eram montados fora do sistema, um PDF por vez,
sem histórico consultável: não havia como ver a evolução desde o início da gestão, comparar com o
período anterior à agência nem saber quais relatórios já tinham sido enviados. A seção 14 do
modelo de dados dizia que relatórios seriam só consultas; isso continua valendo para relatórios
financeiros do workspace, mas os números de mídia do cliente vêm de fora (plataformas de anúncio)
e não podem ser recalculados a partir de nada que o sistema guarde.

## Decisão

- Quatro tabelas, todas com RLS forçada, grants por coluna e FK composta
  `(workspace_id, client_id)`:
  - `client_report_settings`: uma por cliente. Código estável (`report_key`, único no workspace)
    que identifica o cliente no arquivo importado, modelo, início da gestão sobrescrito, metas de
    custo por resultado e ROAS, e a configuração do lembrete (ADR-0039).
  - `client_report_metrics`: números por período (`month`, `week`, `cycle` ou `baseline`), com
    checks de alinhamento de mês, semana e ciclo e uma linha de base por cliente. Detalhes (canais, serviços,
    regiões, produtos) ficam em `breakdowns jsonb`, limitado a 32 KB e validado pelo schema do
    arquivo na entrada e de novo na leitura.
  - `client_reports`: o relatório de um período, com status `draft`/`reviewed`/`sent`, data de
    envio obrigatória quando enviado, destaque, ações e próximos passos. Relatório enviado não é
    excluído nem sobrescrito pela importação; "Desfazer" volta para revisado.
  - `client_report_documents`: versões imutáveis do PDF anexado, no bucket privado
    `workspace-documents`, em `{workspace_id}/reports/...`, só PDF, até 4 MB, com SHA-256. Cada
    anexo é uma nova versão; as anteriores ficam.
- `spend` é o gasto real na plataforma de anúncios e não se confunde com `managed_media`
  (verba prevista no serviço) nem com valores de cobrança. O relatório e o PDF mostram só números
  de mídia, textos e metas: comissão, `clients.notes`, cobranças, verba cobrada e a anotação
  interna (`client_report_metrics.internal_note`) não chegam à folha do cliente.
- Início da gestão: o informado na configuração; senão o contrato mais antigo, o primeiro
  pagamento (`client_directory.first_paid_at`) e por fim o primeiro período com números.
- Entrada na fase 1 é um arquivo JSON versionado (`schema_version: 1`, especificado em
  `docs/reports/`), enviado ou colado na interface, com prévia antes de gravar. A gravação é o RPC
  `import_client_report`, `security invoker`: a RLS do usuário decide o que ele pode gravar, e o
  workspace vem do cliente visível, nunca do arquivo.
- PDF sem biblioteca nova: a página `/relatorios/[id]/imprimir` monta três folhas A4 com CSS
  `@page`, e o navegador salva como PDF. O usuário anexa o PDF gerado; o sistema não guarda HTML.
- Sugestões de texto são regras determinísticas sobre a série (melhor mês, mês fraco, custo
  subindo, investimento sem retorno, meta, concentração, falta de dados), sem IA.
- Exclusão do cliente fica bloqueada quando há relatórios ou números; o reset operacional apaga as
  três tabelas e devolve os caminhos dos PDFs para remoção. Transferência e consolidação de
  cliente não movem relatórios: ficam no cliente de origem arquivado, que é o histórico do que foi
  enviado a ele.
- O modo visitante tem dados fictícios das quatro tabelas; toda ação continua recusada.

## Alternativas consideradas

- Gerar PDF no servidor (Puppeteer, react-pdf): dependência pesada, função grande e fonte própria
  para manter. A impressão do navegador já produz A4 fiel ao que se vê.
- Guardar os números dentro do relatório: perde a série quando o relatório de um mês não existe e
  impede o gráfico de evolução.
- Colunas para cada detalhe: a forma dos detalhes varia por modelo e por plataforma; jsonb
  limitado e validado na entrada e na saída é suficiente.

## Fase 2 (feita em 2026-12-14)

- Período `cycle` (ciclo de cobrança): começa no dia de ciclo do cliente
  (`client_report_settings.cycle_start_day`, 1 a 28) e termina na véspera do mesmo dia no mês
  seguinte. O intervalo é conferido por check e o dia do cliente por gatilho, nos números e no
  relatório. Trocar o dia não invalida ciclos antigos. O arquivo passou à versão 2, que aceita
  `cycle`; a versão 1 continua aceita sem ciclo. Lembrete, calendário, painel do cliente e folha
  do relatório tratam o ciclo (comparação "vs. ciclo anterior", evolução por ciclo).
- Importação por API com chave por workspace (ADR-0040): `GET /api/reports/clients`,
  `POST /api/reports/import` (mesmo JSON da tela) e `POST /api/reports/{id}/document` (PDF da
  próxima versão). O PDF oficial passa a ser o enviado pelo agente; a impressão pelo navegador
  continua como alternativa. Formato e exemplos em `docs/reports/README.md`.

## Fases seguintes

- Link público para o cliente: tabela de compartilhamento com token aleatório guardado só como
  hash, expiração, revogação e escopo de um relatório; rota pública que lê por RPC `security
definer` no schema `private`, devolvendo só os campos da folha. Fica para quando houver demanda,
  porque abre a primeira leitura sem sessão de dados de cliente.
- Meta mensal e anotações do mês já existem (metas na configuração, anotação interna por
  período). Comparação entre clientes e relatório trimestral ficam para depois.

## Verificação

- pgTAP (`client_reports_test.sql`): código e combinações de lembrete válidos, importação,
  reimportação sem duplicar, alinhamento, relatório enviado protegido, PDF fora da pasta recusado,
  exclusão bloqueada, reset com caminhos, e isolamento entre workspaces (leitura, RPC, FK e
  update) e para `anon`.
- pgTAP da fase 2 (`report_api_test.sql`): ver ADR-0040.
- Vitest: períodos (inclusive ciclo), schema v1 e v2 e exemplos publicados, métricas, sugestões, visão do relatório,
  formulários, desfazer e dados do visitante.
- Playwright: `/relatorios` no modo visitante e sem sessão.
