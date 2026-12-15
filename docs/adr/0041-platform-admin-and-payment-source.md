# ADR-0041 — Console de administração, origem do pagamento e extrato

Status: aceita em 2026-12-15.
Relacionadas: [ADR-0004](0004-global-administrator.md), [ADR-0001](0001-financial-natures.md),
[ADR-0018](0018-additional-fee-nature.md), [ADR-0037](0037-expenses-count-by-company-account.md).

## Contexto

Três necessidades chegaram juntas:

1. Gerir as contas de todas as empresas: bloquear, liberar, editar, trocar senha, criar e excluir.
   Até aqui a ADR-0004 previa o papel de administrador global, mas não havia tela nem funções.
2. Saber de onde saiu o dinheiro de cada despesa paga. A ADR-0037 marca na despesa se ela é paga
   pela empresa, decidido no cadastro. Na prática a pergunta só tem resposta na hora de pagar, e
   às vezes a resposta é "as duas": uma dívida de R$ 3.000 paga com R$ 2.500 da conta da empresa
   e R$ 500 de empréstimo.
3. Rastrear o resultado do painel: o cartão mostra um número, mas não de onde ele veio.

## Decisão

### Administração da plataforma

- `private.platform_admins` e `private.platform_admin_audit_events` (ADR-0004). O papel só é
  concedido por `private.grant_platform_admin(email)` (com invólucro `security invoker` em
  `public`), com execute exclusivo de `service_role`,
  pelo script `scripts/grant-platform-admin.mjs`. Não há tela para conceder.
- `private.is_platform_admin` exige perfil ativo: administrador bloqueado perde o acesso.
- Funções `security definer` em `private` com wrapper `public`: listar contas, mudar a situação
  (ativo/bloqueado), editar nome e telefone, agendar exclusão e registrar eventos de ações feitas
  no Auth. Todas começam em `private.require_platform_admin()` e pedem motivo (3 a 500
  caracteres). O administrador não muda a própria situação.
- A listagem devolve só dados de conta e uso agregado (nome da empresa, quantidade de clientes,
  último acesso). Nenhuma policy financeira foi alterada: o administrador continua sem ver
  valores, cobranças ou documentos de outras empresas.
- Ações no Supabase Auth (e-mail, senha, link de recuperação, bloqueio de sessão, criar e apagar
  conta) rodam na Server Action com a chave secreta, e só depois de o banco confirmar o papel e
  gravar o evento. Bloquear também bane a conta no Auth, o que derruba as sessões abertas.
- Excluir apaga na hora a conta, a empresa e tudo dela (`admin_purge_account`, revisão de
  2026-12-15): toda linha com workspace_id em public e private, em passadas até as FKs
  liberarem, os eventos ligados à conta, os arquivos (pela API do Storage) e o login. Fica só o
  evento da auditoria da plataforma. É decisão do dono da plataforma e substitui, para o
  administrador, a exclusão agendada; o pedido feito pelo próprio usuário continua agendado.
- Senha: o padrão é gerar um link de recuperação para enviar à pessoa. Definir uma senha
  provisória fica como alternativa, também auditada. As duas dão ao administrador o acesso à
  empresa do alvo, se ele abrir o link ou usar a senha: exceção aceita, que fica na auditoria.
  Contra outro administrador, link, senha e troca de e-mail são recusados no banco.
- A rota é `/admin` (a ADR-0004 falava em `/platform`), com guarda própria no servidor: quem não
  é administrador, e o visitante, recebe 404.

### Origem do pagamento da despesa

- Na baixa, a pessoa responde "De onde saiu o dinheiro?": conta da empresa (padrão), por fora ou
  dividido. Por fora tem origem (`personal`, `loan`, `third_party`) e, nos dois últimos, quem.
- Colunas novas em `expenses`: `company_paid_amount` (só no pagamento dividido, maior que zero e
  menor que o valor), `outside_source` e `outside_payer`. `settle_expense_and_schedule_next`
  grava tudo na mesma transação da baixa.
- A regra única do quanto saiu da empresa é `private.expense_company_paid_amount`: a parte
  dividida quando existe; senão o valor inteiro se `paid_by_company`, ou zero. O resumo do painel
  passa a somar essa parte; o extrato usa a mesma conta.
- `paid_by_company` continua valendo para a série (ADR-0037). Pagar uma ocorrência por fora muda
  só aquela despesa e a próxima herda o valor dela, como antes. O pagamento dividido não mexe na
  marca: a próxima nasce inteira, com a marca da série. Trocar a marca da série não reescreve
  baixas que já registraram de onde saiu o dinheiro.

### Extrato

- `/extrato` mostra, por período, cada entrada e saída, agrupadas por dia, com o resultado no
  topo, igual ao do cartão do painel que leva até ele.
- Verba de mídia e repasses (ADR-0001, ADR-0018) e o que foi pago por fora aparecem como
  movimentações "fora do saldo": ficam rastreáveis sem mudar o resultado.
- Leitura do período: comparação com o anterior, margem, de onde veio a receita, para onde foi a
  despesa, maior saída, gastos pessoais pagos pela empresa e empréstimos por pessoa.
- Leitura pura das tabelas com RLS; funciona no modo visitante.

## Alternativas consideradas

- Duas despesas para o pagamento dividido: quebra o vínculo com a recorrência, duplica a série e
  o histórico mostra duas contas onde havia uma.
- Uma tabela de pagamentos por despesa (N partes): resolve parcelas e mais de duas fontes, mas o
  caso real são duas partes. Fica para quando houver pagamento parcial em datas diferentes.
- Conceder administrador por e-mail no ambiente: rejeitado na ADR-0004.

## Verificação

- pgTAP `platform_admin_console_test.sql`: não administrador barrado em todas as funções, motivo
  obrigatório, auto-bloqueio impedido, eventos imutáveis, concessão só por `service_role`.
- pgTAP `expense_payment_source_test.sql`: dividido, por fora com origem, validações e o resumo do
  painel somando só a parte da empresa.
- Vitest: origem do pagamento (`payment-source`, `payment-source-fields`), regras do extrato
  (`statement`) e da listagem de contas (`platform-admin-users`).
