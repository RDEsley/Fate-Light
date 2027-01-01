# Changelog

Todas as mudanças relevantes do Fate Light são registradas neste arquivo a partir do estado atual do
projeto. O versionamento segue SemVer.

## [Unreleased]

## [0.90.0] - 2027-01-01

### Added

- Busca geral no topo: clientes, cobranças, despesas, domínios, serviços e produtos.
- Resultado previsto do mês no alto da visão geral, com o que entrou, saiu e ainda falta.
- Ação de cada pendência à vista na lista "Precisa de atenção".

### Changed

- Cobranças e Despesas abrem no mês atual, com "Tudo" ao lado; os totais seguem os filtros.
- Menu agrupado em Financeiro, Cadastros e Sistema, sem borda nos itens inativos.
- Cabeçalho das páginas em uma faixa só.
- "Marcar como enviado" é ação secundária e pede confirmação com etapas pendentes.
- A página Financeiro passa a se chamar Planejamento financeiro.
- O botão do assistente só aparece quando ele pode responder.

### Fixed

- "Último acesso" mostrava a data do login; agora acompanha o uso da conta.
- Nome repetido na linha quando a empresa tem o nome do cliente.
- Contagem de domínios cancelados considera o filtro inteiro, não só a página.
- Textos cortados e títulos espremidos em telas de 360 px.
- Menu sumia ao carregar Produtos e Planejamento, e o login perdia o destino nessas telas.

## [0.89.0] - 2027-01-01

### Added

- Página Financeiro: saldo conferido, dinheiro disponível, destinos com meta, próximo passo, plano
  do mês, simulador e histórico com desfazer.
- Sugestão de divisão do dinheiro com motivo por destino e ajuste em reais ou percentual.
- Cadastro de dívidas com previsão de quitação, economia do pagamento extra e parcela em Despesas.
- "Separar este dinheiro" no aviso de recebimento.

## [0.88.0] - 2027-01-01

### Added

- Produtos próprios: cadastro, recebimentos, custos vinculados, média, melhor e pior mês.
- Lembrete mensal, sem valor, para registrar a receita de um produto.
- Faixa de receita variável ao lado da previsão de caixa, fora dos totais.
- Transferência conferida de lançamentos de um cliente para um produto.

### Changed

- Cobranças, extrato, busca e exportação mostram o nome do produto quando a receita é dele.

## [0.87.0] - 2027-01-01

### Added

- A edição de uma despesa a pagar troca o cliente e a recorrência, sem encerrar a série.
- Alerta de domínio com pelo menos 30 dias de antecedência e criação da despesa de renovação
  ligada ao domínio.
- Campo de valor nos lembretes.
- Opção "Diluir despesas não mensais" na visão geral.
- Sugestão de recorrência para despesas avulsas que se repetem.

### Changed

- Cortesias a confirmar ficam num grupo próprio em Cobranças, fora das pendentes e dos totais.

### Fixed

- Os grupos de Cobranças e Despesas mostram o total do filtro, e não só o da página.
- O cadastro da empresa recusa estado inexistente, CEP incompleto e textos de exemplo.
- O calendário abre sobre o formulário em vez de empurrar o conteúdo da janela.

## [0.86.1] - 2026-12-26

### Changed

- O símbolo da marca segue o desenho do logo original, com as folhas de duas faces e a estrela de
  oito pontas.
- O ícone da aba e do aplicativo mostra só o símbolo, legível também nos tamanhos pequenos.

## [0.86.0] - 2026-12-23

### Added

- Recibo de cobrança paga, pronto para imprimir ou salvar em PDF.
- Exportação do Extrato em Excel e CSV, com o período, o tipo e a busca da tela.
- "Limpar filtros" nas listas que ficam sem resultado, com o motivo explicado.

### Changed

- "Novo cliente" fica no topo de Clientes, como nas outras telas.
- Nomes, plurais, ícones e estados vazios seguem o mesmo padrão em todo o sistema.
- O menu do celular destaca "Mais" quando a página aberta está dentro dele.

### Fixed

- Editar, cancelar, renovar ou excluir em Cobranças, Despesas e Domínios mantém os filtros e a página.
- Valor com desconto exibido em Serviços arredonda os centavos como a cobrança gerada.
- Entrar no sistema a partir de um link do Extrato volta para o Extrato.
- As exportações em Excel de Cobranças, Despesas e Domínios voltam a funcionar no site publicado.
- O tutorial abre só na Visão geral e não cobre mais uma janela aberta.
- No celular, a aba ativa da ficha do cliente fica sempre à vista.

### Security

- O assistente interrompe a leitura de pedidos acima do tamanho permitido.

## [0.85.3] - 2026-12-19

### Fixed

- O menu de exportar abre inteiro dentro da tela do celular.
- A lista e a ficha de clientes não passam mais da largura da tela em aparelhos estreitos.
- Os campos usam letra de 16px no celular, e o iOS deixa de aproximar a tela ao tocar neles.
- Confirmar e voltar ficam sempre visíveis nas janelas de receber e pagar.
- Termos e Privacidade mostram títulos e listas em vez das marcas do Markdown.

### Changed

- No celular, botões do topo e filtros preenchem a linha, nomes longos usam até duas linhas e os
  números da ficha e dos relatórios ficam em duas colunas.
- Áreas de toque maiores em links, filtros e ícones de ajuda.

## [0.85.2] - 2026-12-19

### Fixed

- Campo de dinheiro aceita o teclado do celular, substitui o valor selecionado ou colado e lê
  "1.500" como mil e quinhentos.
- Paginação de Cobranças, Despesas, Clientes e Histórico não repete nem pula registros empatados.
- Busca de despesas encontra as categorias padrão pelo nome.
- Editar um domínio não apaga mais o vínculo com uma empresa arquivada.
- Reajuste recorrente mantém o dia depois de um mês mais curto.
- Importação avisa quando a frequência de um serviço não é aceita.
- Tutorial, ficha do cliente e folha do relatório cabem na tela do celular.

## [0.85.1] - 2026-12-19

### Security

- Dependência `semver` atualizada para as versões que corrigem consumo excessivo de CPU.

## [0.85.0] - 2026-12-19

### Changed

- Página de Chaves de API mais simples: criação em uma linha e revogadas recolhidas.

### Fixed

- Chave ativa antiga não some mais da lista quando há muitas revogadas.

## [0.84.0] - 2026-12-19

### Changed

- Página de WhatsApp com a mensagem de cobrança em destaque e o envio automático em um painel só.

### Removed

- Escolha de regime gerencial na empresa e no cadastro inicial, que não tinha efeito.

### Fixed

- Modelo do WhatsApp sem dias, ou dias sem modelo, é apontado no campo em vez de descartado.

## [0.83.0] - 2026-12-19

### Changed

- Configurações da empresa mais curtas, com aviso ao sair sem salvar.

### Fixed

- CPF ou CNPJ da empresa passa a ter os dígitos verificadores conferidos, como nos clientes.

## [0.82.0] - 2026-12-19

### Changed

- Perfil mostra uma seção por vez, com link direto para cada uma.
- Foto de perfil trocada ao lado do nome, em um passo.
- O bichinho do sistema volta a aparecer dormindo em todo lugar, inclusive na Central de Alertas.

### Fixed

- Espaço vazio no formulário de troca de senha.

## [0.81.0] - 2026-12-19

### Changed

- O bichinho do sistema tem uma expressão por lugar: cochila no sino, comemora no painel, fica de
  vigia na Central de Alertas e pisca em Relatórios.

## [0.80.0] - 2026-12-19

### Added

- Cada linha do Histórico abre a cobrança, a despesa, o domínio ou o serviço correspondente.

### Changed

- Histórico em lista única por dia, com cor pela ação e filtro de tipo em botões.
- Abas de configurações abrem no celular já na aba atual.
- Aviso "Tudo em dia" do painel com fundo branco.

## [0.79.0] - 2026-12-19

### Added

- Etapas da importação à vista e planilha aceita ao ser solta na área de envio.
- Últimas importações mostram o que entrou em cada uma.

### Changed

- Prévia da importação com as contagens em uma lista só e modelo para baixar no topo.

### Fixed

- Resultado da importação mostrava os nomes internos dos registros.

## [0.78.0] - 2026-12-19

### Changed

- Extrato com lançamentos em lista contínua por dia e setas próprias para entradas e saídas.
- Dinheiro fora do saldo só aparece no Extrato quando houve movimento no período.
- Conciliação com o banco acessível pelo topo do Extrato.

### Fixed

- "Tudo em dia" do painel e "A enviar" de Relatórios usam o bichinho do sistema.
- Observações dos lançamentos não são mais cortadas no celular.

## [0.77.0] - 2026-12-19

### Changed

- Relatório do mês e Importar no topo de Relatórios; cada formulário abre só quando pedido.
- Prazo de envio e situação dos relatórios com ícone ao lado do texto.
- Resultados do cliente em duas colunas contínuas, com a configuração no fim depois de preenchida.
- Painéis recolhidos e estados vazios com borda contínua.

### Fixed

- Botão de excluir relatório aparecia sem estilo na página do relatório.

## [0.76.0] - 2026-12-19

### Changed

- Novo domínio no topo; o formulário abre só quando pedido.
- Totais e situação dos domínios com ícone ao lado do texto.
- "Tudo em dia" no painel com um broto animado, encostado no cabeçalho do bloco.

### Fixed

- Cortesia em aberto aparece como "A confirmar" no resumo da ficha do cliente.

## [0.75.0] - 2026-12-18

### Changed

- Nova despesa no topo; o formulário abre só quando pedido.
- Totais de Despesas como atalhos para os filtros e situação com ícone.

## [0.74.0] - 2026-12-18

### Changed

- Novo serviço no topo do catálogo; o formulário abre só quando pedido.
- Cartões do catálogo marcam só o serviço inativo.
- Bloco de atenção sem pendências da semana mostra "Tudo em dia" com selo animado.

## [0.73.0] - 2026-12-18

### Changed

- Novo alerta no topo da central; o formulário abre só quando pedido.
- Tipo e prazo dos alertas com ícone ao lado do texto.

## [0.72.0] - 2026-12-18

### Added

- Totais de Cobranças como atalhos para os filtros e situação com ícone em cada cobrança.

### Changed

- Nova cobrança no topo de Cobranças; o painel só abre quando pedido.
- Títulos das seções da ficha do cliente em cartão e título no topo da ficha.

### Fixed

- Bloco de atenção do painel abria vazio quando não havia alertas da semana.
- Filtro de empresas da ficha não quebra mais em várias linhas no celular.

## [0.71.0] - 2026-12-18

### Added

- Resumo da ficha do cliente como painel: próxima cobrança, serviços ativos e histórico recente.

### Changed

- Topo da ficha com avatar, contatos e recebido em destaque com a proporção já recebida.
- Abas de seção e rótulo da empresa com mais contraste.
- Esconder valores no menu do perfil; acessibilidade fora da barra do topo.

## [0.70.0] - 2026-12-18

### Added

- Edição do cliente em abas: dados, empresas e marcas e receita anterior.

### Fixed

- Abrir a aba de uma âncora não gera mais erro do React no console.

## [0.69.0] - 2026-12-18

### Added

- Ficha do cliente em abas, com cabeçalho de números e histórico com busca e paginação.
- Busca do topo em destaque, com atalho "/" e o assistente ao lado.
- "Tudo em ordem" com o mascote no bloco de atenção do painel.

### Changed

- Extrato dentro de Relatórios e Importar no rodapé do menu.
- Tela cheia no menu do perfil; valores e acessibilidade agrupados.
- Símbolo da marca redesenhado em vetor.

## [0.68.3] - 2026-12-15

### Fixed

- Datas sugeridas (pagamento, calendário, início de serviço) seguem o fuso da empresa.
- API de relatórios confere a chave antes de ler o PDF e limita o corpo lido.
- Relatórios, catálogo e meses com números sem cortes silenciosos de linhas.
- PDF enviado em paralelo recebe a próxima versão em vez de falhar.
- Marcar relatório como enviado exige data válida.
- Rótulos de período corretos para ciclo e relatórios vizinhos.
- Painel avisa quando a divisão das despesas não carrega.
- Download do arquivo da agenda confiável no Safari e no Firefox.
- Lembrete com título vazio é recusado no campo, sem perder o formulário.

## [0.68.2] - 2026-12-15

### Fixed

- Prévia da importação acusa o que a gravação recusaria: data de pagamento fora de Pago, status desconhecido, despesa cancelada, Empresa/Marca inexistente e nomes com acento diferente.
- Lembrete de renovação do contrato sai de Alertas ao tirar a data de fim ou arquivar.
- Total já recebido com data futura é recusado no campo.
- Ficha do cliente mostra todas as cobranças pendentes e todos os clientes de destino.
- Inativar cliente pode ser desfeito pelo aviso.
- Botões da importação não ficam presos após falha de conexão.

## [0.68.1] - 2026-12-15

### Fixed

- Baixa de despesa pela central de alertas respeita a origem já registrada da série.
- Pagamento dividido não muda mais a marca "conta da empresa" da série.
- Trocar a marca da série preserva baixas que já registraram de onde saiu o dinheiro.
- Painel e exportação em CSV contam a parte paga pela empresa como o extrato.
- Administrador não gera link, senha ou troca de e-mail para outro administrador.
- Bloqueio e liberação avisam quando o login não foi barrado ou liberado.

## [0.68.0] - 2026-12-15

### Added

- Exclusão definitiva pela administração: conta, empresa, registros e arquivos apagados na hora.
- Exclusão de relatórios não enviados direto da lista de Relatórios.

### Changed

- Administração redesenhada em cartões, com cor por situação e contadores coloridos.

### Fixed

- Colunas do pagamento dividido que faltavam em produção e derrubavam Extrato e Despesas.
- O atalho de Administração não some mais durante a troca de página.

## [0.67.0] - 2026-12-15

### Added

- Administração da plataforma em /admin: contas de todas as empresas, edição, senha, bloqueio,
  criação e exclusão, com motivo e trilha de auditoria imutável, sem acesso a dados financeiros.
- Origem do pagamento na baixa da despesa: conta da empresa, por fora (pessoal, empréstimo ou
  outra pessoa) ou dividido entre os dois.
- Extrato em /extrato, aberto pelo resultado do painel, com lançamentos por dia, valores fora do
  saldo, comparação com o período anterior e leitura de receita, despesa e empréstimos.

### Changed

- Card de clientes reorganizado: situação de pagamento em destaque, números com rótulo e
  observação em cor neutra.
- O painel soma só a parte da despesa paga pela conta da empresa.

### Fixed

- Gerenciadores de senha deixam de preencher os campos de busca com o e-mail da conta.

## [0.66.1] - 2026-12-15

### Fixed

- Validação da chave de API sem a referência de coluna ambígua que fazia toda chamada falhar.
- Tipos do banco na ordem gerada pela CLI, como a verificação do CI espera.

## [0.66.0] - 2026-12-14

### Added

- Relatório por ciclo de cobrança: com o dia do ciclo definido na configuração do cliente (1 a
  28), números e relatório vão do dia do ciclo à véspera do mesmo dia no mês seguinte. Lembrete,
  calendário, painel do cliente e folha do relatório passam a falar em ciclo.
- Formato 2 do arquivo de relatório, com o período `cycle`; o formato 1 continua aceito.
- Chaves de API em Configurações: criar (a chave aparece uma vez), listar e revogar.
- API de relatórios para o agente: listar clientes, importar o arquivo e anexar o PDF oficial,
  com limite de 60 chamadas por hora por chave. Documentação e exemplos em `docs/reports/`.

## [0.65.0] - 2026-12-14

### Changed

- "Novo relatório" virou "Relatório do mês": um calendário de mês e ano mostra só os meses com
  números importados ou com relatório, marcados pela situação, e o botão diz se vai abrir o
  relatório existente ou criar o rascunho. Cliente sem números mostra o aviso e o atalho para
  importar; o servidor também recusa criar relatório de mês sem números.
- Resultados do cliente navegam entre os meses com números e criam ou abrem o relatório do mês
  mostrado. O relatório ganha as etapas (números, textos, PDF, enviado) e as setas para os
  relatórios vizinhos do cliente.

### Fixed

- A lista de clientes de um formulário aberto ficava atrás do bloco seguinte da página (visto
  em Relatórios). As animações de entrada não deixam mais o conteúdo preso numa camada própria.
- No celular, "há 47 dias" e "Sem data" quebravam no meio nas listas de cobranças e despesas.
- Os links para importar o arquivo do relatório abrem o painel de importação já aberto.
- A assinatura da marca no menu e no manifesto volta a ser "Clareza financeira. Caminho certo.".
- Importar dados ganhou título próprio na aba do navegador.
- Removida do banco uma tabela órfã (`email_verification_status`), criada fora das migrations
  e nunca usada pelo sistema.

## [0.64.0] - 2026-12-14

### Added

- Relatórios de clientes: arquivo por cliente com status (rascunho, revisado, enviado), data de
  envio, busca e filtro em `/relatorios`, e a seção "Relatórios" na ficha do cliente.
- Resultados do cliente: cartões contra o mês anterior e contra antes da gestão, evolução desde o
  início da gestão com a linha de base, origem dos resultados, linha do tempo das ações e
  sugestões de texto por regras.
- Importação de números e textos por arquivo JSON (schema versionado em `docs/reports/`), com
  prévia antes de gravar.
- Versão para PDF em até três páginas A4, nos modelos de serviço local e e-commerce, e anexo do
  PDF enviado com versões.
- Lembrete de envio por cliente (mensal pelo vencimento ou dia fixo, ou semanal), na Central de
  atenção e em Alertas; some quando o relatório é marcado como enviado, com "Desfazer".

## [0.63.3] - 2026-12-11

### Changed

- O primeiro mês da previsão de caixa passa a se chamar "(restante do mês)" em vez de
  "(a partir de hoje)", deixando claro que mostra só os dias que ainda faltam.

## [0.63.2] - 2026-12-09

### Fixed

- Valores dentro dos selos do card do cliente e da empresa/marca apareciam como um selo cinza
  dentro do selo vermelho ou verde. O valor volta a herdar a cor do selo.
- Com os valores escondidos, os pontos herdam a cor do lugar (vermelho no vencido, verde no
  recebido) em vez de ficarem sempre cinza.

## [0.63.1] - 2026-12-09

### Fixed

- A previsão de caixa projetava receita de serviço recorrente ativo que ficou sem cobrança
  pendente, embora nada seja cobrado até a próxima ser gerada. Esses serviços saem da projeção e
  aparecem em "Fora da previsão", com o caminho para a ficha do cliente.
- "Fora da previsão" diz que o atraso é de receita própria, para não parecer contradizer o
  "A receber atrasado" da agenda, que mostra o valor bruto.

## [0.63.0] - 2026-12-09

### Added

- Domínio sem cliente, para o site e os domínios da própria empresa.
- "Buscar data e registrador no registro" preenche o cadastro do domínio pelos dados públicos do
  RDAP.
- Renovação de domínio por 1, 2, 3 ou 5 anos, com a opção de lançar o custo em Despesas como pago.
- Filtro "Vencidos" em Domínios, números do resumo que filtram a lista e exportação em planilha e
  CSV com os filtros da tela.
- A linha do domínio mostra quanto falta para vencer ("em 12 dias", "há 3 dias").

### Changed

- Toda despesa que saiu da conta da empresa entra no painel, inclusive a pessoal e o repasse; a
  natureza passa a ser informativa e o detalhamento aparece em "Despesas pagas". Despesa paga com
  dinheiro de fora pode ser marcada como tal e fica fora do resultado (ADR-0037).
- Domínio com renovação automática e data vencida pede "Confirmar renovação" em vez de aparecer
  como vencido.
- O resumo de Domínios conta os próximos 30 dias, o mesmo recorte do filtro "Vencendo".

## [0.62.0] - 2026-12-09

### Added

- Despesa fixa pode se repetir todo mês, a cada 2, 3 ou 6 meses ou todo ano. A lista, a
  exportação e a previsão de caixa mostram e usam a frequência de cada série.

### Changed

- "Parar mensal" passa a se chamar "Parar repetição", e os avisos de série deixam de dizer
  "mensal" quando a frequência é outra.

## [0.61.1] - 2026-12-09

### Fixed

- "Paga pela empresa" marcado numa ocorrência pendente não chegava à já paga, e o painel não
  mostrava a retirada. A marca agora vale para a série inteira, e o botão mostra o estado ligado.
- Chave "Paga pela conta da empresa" desalinhada do seletor de natureza no formulário.

## [0.61.0] - 2026-12-09

### Added

- Despesa pessoal pode ser marcada como paga pela conta da empresa, no cadastro, na edição ou nos
  detalhes da despesa já paga. O painel mostra o total dessas retiradas no período e quanto sobra
  do resultado depois delas, sem mudar o resultado gerencial.

### Changed

- O card do cliente mostra o responsável abaixo do nome; sem responsável, a razão social. O campo
  do cadastro passa a se chamar "Nome da empresa ou do cliente".
- O sino mostra todas as notificações abertas, não só as quatro primeiras.

### Fixed

- Notificações dispensadas voltavam ao sino logo depois, ao trocar de tela.

## [0.60.0] - 2026-12-09

### Added

- Central de alertas: os grupos Atrasados, Esta semana, Mais adiante e Sem data prevista podem ser
  recolhidos, e a escolha fica salva no dispositivo.

## [0.59.0] - 2026-12-09

### Added

- Cobranças e Despesas exportam em planilha do Excel (.xlsx), com cabeçalho fixo, filtro, valores
  em reais, datas de verdade e total no fim. O CSV continua disponível.

### Changed

- "Conciliar extrato" e o menu "Exportar" ficam no cabeçalho de Cobranças e Despesas.
- Colunas da exportação na ordem de leitura: vencimento, situação, de quem é e valores primeiro.
- Prévia da mensagem de cobrança com cara de conversa do WhatsApp: fundo, ponta do balão e hora.

### Fixed

- Menus abertos pelas ações do topo da página ficavam por baixo da lista.

## [0.58.0] - 2026-12-09

### Added

- Painel: "Precisa de atenção" pode ser recolhido, deixando só a contagem e o acesso à central de
  alertas. A escolha fica guardada no navegador.

### Changed

- Avisos mais enxutos: cartão branco com borda fina e sombra suave, cor só no ícone e a ação como
  botão pequeno à direita.

## [0.57.0] - 2026-12-09

### Added

- Serviço: preço promocional e lembrete de reajuste mostram o cartão "Como fica", com o novo
  valor, a diferença em R$ e %, o período da promoção, a data em que o valor cheio volta, o
  desconto total e a data do lembrete de reajuste.

### Fixed

- A barra de alterações não salvas fica presa ao rodapé da tela, e não ao fim da página.

## [0.56.0] - 2026-12-08

### Added

- "Desfazer" no aviso depois de arquivar cliente, contato, contrato ou empresa/marca, tirar um
  domínio do acompanhamento, inativar um serviço do catálogo ou resolver um lembrete sem repetição.
  O aviso fica 10 segundos (pausa com o ponteiro em cima) e fecha no "x".
- Mensagem de cobrança com rodapé opcional em itálico e imagem escolhida entre a padrão, uma
  enviada (guardada em armazenamento privado) ou nenhuma.
- Configurações → WhatsApp: barra de alterações não salvas, com "Descartar" e "Salvar alterações";
  sair da página com mudança pendente pede confirmação.
- Lembrete de reajuste "Uma vez" (daqui a N meses) ou "Sempre" (a cada N meses), por porcentagem
  ou pelo novo valor mensal, com a diferença em R$ e % calculada na hora. O cartão do serviço
  registra o reajuste feito.

### Fixed

- Cobrar pelo WhatsApp no computador: a prévia explica que a imagem está copiada e precisa ser
  colada na conversa, porque o link do WhatsApp só leva texto. Ações em duas colunas iguais.
- Depois de editar, receber ou corrigir, a tela volta para a lista com os filtros de antes e abre
  o registro afetado.

## [0.55.0] - 2026-12-08

### Added

- Cobrar pelo WhatsApp sem a API da Meta: botão "Cobrar" nas cobranças pendentes (lista e ficha do
  cliente) mostra a mensagem como o cliente vai ver, com nome, serviço, valor, vencimento, PIX e o
  canal do comprovante, e abre a conversa no WhatsApp com o texto pronto. Com imagem configurada,
  o celular envia imagem e legenda juntas; no computador a imagem vai copiada. O envio fica
  registrado na cobrança ("Lembrete enviado hoje") para não cobrar duas vezes.
- Configurações → WhatsApp: "Mensagem de cobrança" com chave PIX, canal para o comprovante,
  imagem e prévia; o envio automático pela Meta passa a ser a parte avançada.
- Central de atenção (sino): cada aviso pode ser dispensado no "x", e "Limpar tudo" dispensa
  todos. A escolha fica salva no dispositivo; o aviso volta se o prazo ou a gravidade mudarem, e
  continua em Alertas.
- Sino vazio: "Tudo em ordem." com o bichinho do carregamento dormindo e soltando "Z" animados
  (parado quando a animação está desligada).

### Fixed

- "Esconder valores" vale para o sistema inteiro (Cobranças, Despesas, Domínios, Alertas, Clientes,
  ficha, Serviços e modais), não só para o painel. Esconde apenas dinheiro, inclusive receita e
  resultado; datas, prazos e quantidades continuam à vista. Os pontos ocupam largura fixa, sem o
  vão que sobrava ao lado deles.
- WhatsApp: celular antigo sem o nono dígito (`(61) 9999-1234`) ganha o 9 e fixo fica como está.
  Número com código de operadora (`0 41 61 …`) não vira mais DDI de outro país, e número com `+`
  ou `00` de fora do Brasil não ganha mais o 55.

## [0.54.1] - 2026-12-07

### Changed

- Seletores de período em fonte arredondada (Nunito), servida pelo próprio domínio.
- Domínios: ativos primeiro e cancelados num bloco recolhível no fim da lista.
- Catálogo em "Todos" e serviços da ficha do cliente: ativos antes dos inativos/encerrados.

## [0.54.0] - 2026-12-07

### Changed

- Cobranças e Despesas: busca, período e "Filtrar" numa linha; os recortes ficam numa linha só
  embaixo, e o período ativo ganha destaque e um botão para limpar.
- Período analisado: rótulo em negrito e datas em peso normal.

### Added

- "Pagas" e "Resolvidas" podem ser recolhidas; a escolha fica salva no dispositivo.

### Security

- Confirmação de e-mail: o tipo do link é validado antes de verificar o token (alerta do CodeQL).

## [0.53.0] - 2026-12-07

### Added

- Despesas: "De quem é o custo" (da empresa, pessoal ou repasse de terceiro, com quem reembolsa) e
  filtro correspondente. Só o custo da empresa entra em despesas pagas, resultado e previsão de
  caixa (ADR-0036).
- Despesas: pagamento automático, ligado ao criar ou editar; o agendador diário dá a baixa no
  vencimento e registra no histórico.
- Alertas: busca por assunto, cliente, valor ou data.
- Listas com 15 linhas por página e opção de 50, 100, 200 ou 500 em Despesas, Cobranças,
  Domínios, Clientes, Histórico e Alertas.
- Ilustração quando não há nada pendente, no painel e na central de alertas.

### Changed

- Alertas: "Criar" fica entre os filtros e a lista, como em Cobranças e Despesas.
- Botão de Acessibilidade redesenhado e período analisado em destaque.

### Fixed

- "Esconder valores" oculta só dinheiro; datas e nomes de meses continuam visíveis.

### Migration

- `20261207135422_expense_scope_and_auto_pay`: aplicar antes de publicar o app.

## [0.52.0] - 2026-12-06

### Added

- Painel: previsão de caixa do restante do mês e dos dois seguintes, com entra, sai e saldo, a
  parte ainda não lançada e o que ficou fora (atrasos e cobranças sem data). É cálculo de
  leitura, não lançamento (ADR-0035).
- Painel: a agenda de atenção mostra quanto está atrasado a receber, quanto vence na semana e
  quanto há a pagar, e reserva lugar para o que vence na semana mesmo com muitos atrasos.
- Cobranças e Despesas: filtro por período (de/até); pendentes pelo vencimento, pagas pelo dia do
  pagamento. Os cartões do painel abrem as listas no mesmo período que somaram.
- Cobranças e Despesas: "Exportar CSV" com os mesmos filtros da tela, pronto para o Excel em
  português (ponto e vírgula, datas DD/MM/AAAA e valores com vírgula).
- Clientes: o cartão mostra o valor em atraso e leva às vencidas do cliente; o filtro "Em atraso"
  lista de quem deve mais para quem deve menos.

### Changed

- "Nova despesa" e "Acompanhar domínio" do painel chegam com o formulário aberto.
- Depois de aplicar um serviço, a ficha abre nas cobranças pendentes.
- Avisos de erro ficam na tela até serem fechados; os demais pausam também com foco ou toque.
- O resumo de Cobranças mostra, embaixo do bruto, a receita própria, a mesma do painel.

### Fixed

- Clientes: cobrança que vence hoje não aparece mais como vencida entre 21h e meia-noite, e o
  ganho do cartão soma o adicional que é receita, como a ficha e o painel. Requer a migration
  `20261206225505_client_directory_workspace_today_and_overdue_amount`.
- Conversão de valores mantém o sinal negativo, e o resultado do painel é calculado em centavos.

## [0.51.1] - 2026-12-06

### Fixed

- A lista de categorias de despesa não é mais cortada no modal de edição nem fica atrás da
  navegação do celular.
- Categoria criada aparece na lista sem recarregar a página.
- Nome de categoria com "\*" não casa mais com outra categoria salva.

## [0.51.0] - 2026-12-06

### Added

- Categoria da despesa aceita digitação: escolha uma opção ou digite uma nova, que fica salva na
  lista com a primeira letra maiúscula (ADR-0034).
- Categorias criadas pelo usuário têm um "x" para sair da lista; as despesas que já as usam não
  mudam.

### Changed

- "Nova cobrança" passa a ficar abaixo da busca, como nas outras listas.

## [0.50.0] - 2026-12-06

### Added

- Cobranças "Sem data prevista": ficam pendentes em Alertas e em Cobranças (filtro "Sem data"),
  sem nunca vencer, até serem pagas ou ganharem data (ADR-0032).
- Excluir uma parcela pendente permite escolher entre só ela e todas as pendentes da venda
  parcelada (ADR-0033).
- Venda única que ficou sem cobrança mostra aviso e gera as parcelas de novo.

### Changed

- Ficha do cliente reordenada (Serviços, Cobranças, Histórico, Lembretes, Contatos, Contratos,
  WhatsApp, Opções avançadas), com Arquivar na barra do topo.
- Editar serviço abre com "Personalizar preço e agenda" recolhido.

## [0.49.0] - 2026-12-06

### Added

- Despesas: "Corrigir data do pagamento" nos detalhes da despesa paga, sem excluir e lançar de
  novo, pela RPC `correct_expense_payment_date` (ADR-0031).

## [0.48.0] - 2026-12-06

### Added

- Painel: agenda única de atenção no lugar das seis listas e gráfico dos últimos seis meses
  (receita própria, despesas pagas e resultado), com a verba de mídia à parte.
- Cobranças: painel "Nova cobrança" com escolha do cliente e filtros "Vencidas" e
  "Próximos 7 dias". Despesas: filtro "Vencidas".

### Changed

- Ficha do cliente com nova ordem das seções, notas unificadas e atalhos para cada seção.

## [0.47.0] - 2026-12-06

### Added

- Cobrança paga: corrigir a data do pagamento sem excluir e relançar (ADR-0031). Requer a
  migration `20261206135601_correct_paid_charge_payment_date`.
- Cobranças e Despesas: resumo no topo com vencidas, a vencer e recebido/pago no mês.

### Changed

- Botão de acessibilidade na barra do topo, sem cobrir as listas.
- Selos do cartão de cliente com nome ("2 serviços", "1 vencida"); e-mail do contato em uma
  linha e cartões de contato e contrato mais largos.

### Fixed

- Classes de tamanho e peso voltam a valer nos botões.

## [0.46.0] - 2026-12-06

### Added

- Contratos na ficha do cliente: vigência, prazo mínimo, multa, renovação automática,
  observações e anexo privado, com lembrete em Alertas 30 dias antes do fim.

### Changed

- Exclusão, transferência e "EXCLUIR TUDO" passam a considerar contratos.

## [0.45.0] - 2026-12-05

### Added

- Recebimento com o modo "Percentual sobre um valor": a comissão é calculada na hora e entra
  como extra já pago.
- Calculadora da cobrança avulsa por percentual, com limite opcional.

## [0.44.0] - 2026-12-05

### Added

- Ficha do cliente com contatos adicionais rotulados (WhatsApp, fixo, financeiro e outros).
- Data opcional nas observações de atenção, que cria um lembrete em Alertas.

## [0.43.1] - 2026-12-05

### Fixed

- A lista de clientes deixa de contar como vencidas as cobranças de serviços pausados, como o
  painel já fazia (ADR-0015). Nova migration da view `client_directory`, coberta por pgTAP.

## [0.43.0] - 2026-12-05

### Added

- Busca de clientes e empresas/marcas ignora acentos ("sergio" acha "Sérgio"), também na busca
  relacionada das listas e no aviso de cadastro duplicado (extensão `unaccent` e coluna gerada
  `search_text`).

## [0.42.0] - 2026-12-05

### Added

- Aviso de possível duplicidade ao criar cliente ou empresa/marca (nome, e-mail, telefone, site,
  CPF/CNPJ), inclusive em empresas de outros clientes; salva só depois da confirmação.
- Domínios: "Renovado por 1 ano" avança o vencimento em um clique, sem renovar duas vezes por
  engano.

### Fixed

- Busca de clientes encontra documento e telefone sem pontuação.
- Cobranças: baixa repetida avisa que a cobrança já estava recebida.
- Anexos: o registro sai antes do arquivo; falha na limpeza vira aviso.
- Salvar as configurações da empresa não desfaz mais a antecedência dos alertas alterada no
  Perfil.

## [0.41.4] - 2026-12-05

### Fixed

- Importação: os avisos da prévia apontam a aba e a linha reais da planilha, e linhas em branco
  no CSV não deslocam mais a numeração.
- Importação: receita, verba de mídia ou adicional negativos são recusados em cobranças e
  serviços, em vez de virarem valor positivo; despesa com sinal de menos é aceita com aviso.
- Histórico: a busca pelo nome encontra a atividade de clientes arquivados e avisa quando o
  resultado pode estar incompleto.

## [0.41.3] - 2026-12-05

### Security

- `minimatch` 11.0.10, que corrige um alerta de dependência de gravidade baixa.

## [0.41.2] - 2026-12-05

### Fixed

- O painel deixa de contar cobranças de serviço pausado como alerta, e a divisão entre atrasados
  e a vencer sai da lista de Alertas e soma o total.
- A busca encontra clientes arquivados e avisa quando o resultado está incompleto.

### Changed

- Índices para três chaves estrangeiras compostas.

## [0.41.1] - 2026-12-05

### Fixed

- Vínculo com item arquivado do catálogo aparece na edição do serviço.
- Busca pela razão social da empresa/marca em Cobranças, Despesas e Domínios.
- O painel informa a janela real dos itens a vencer.

## [0.41.0] - 2026-12-05

### Added

- Edição do serviço do cliente permite trocar ou remover o vínculo com o catálogo.

## [0.40.1] - 2026-12-05

### Fixed

- A migration que renomeia as cobranças pendentes junto com o serviço autoriza antes de travar a
  linha.

## [0.40.0] - 2026-12-05

### Added

- Renomear um serviço do cliente renomeia também as cobranças pendentes dele.
- A busca da lista de clientes encontra marcas, descrição e links.

### Fixed

- Clientes mostra um erro, e não uma página 404, quando a consulta falha.
- Campos de número inteiro não corrigem mais o valor enquanto ele é digitado.
- O painel mostra o mesmo total de alertas abertos da central.
- O selo de cortesia fica separado do botão de confirmar.
- Gerenciadores de senha deixam de preencher os campos de busca.

## [0.39.2] - 2026-12-04

### Fixed

- Ciclo de R$ 0 fica fora do contador e das listas de vencidas do painel e do cartão do cliente,
  e os lembretes do WhatsApp ignoram cobranças de valor zero.

## [0.39.1] - 2026-12-04

### Fixed

- O valor que vem de antes do período, no painel, é calculado em centavos.
- Ciclo de cortesia de R$ 0 aparece neutro no cartão do serviço, na lista e nos alertas.
- Links repetidos na ficha do cliente não duplicam chaves.

## [0.39.0] - 2026-12-04

### Added

- Clientes: campo "Descrição e acordos", separado das observações de atenção.
- Cobranças: ciclo de R$ 0 aparece como "A confirmar" e é confirmado com um clique.
- Serviços: atalho de cortesia e promoção encerrada como nota discreta.
- Comissão: limite e percentual lembrados por cliente.

### Changed

- Botão flutuante de acessibilidade menor dentro do sistema.

## [0.38.0] - 2026-12-04

### Changed

- Painel: "Receita própria pendente" inclui cobranças vencidas de meses anteriores e mostra
  quanto vem de antes do período.
- Clientes: o cartão mostra dois contatos e guarda o resto em "Mais".
- Serviços: ciclo vencido e não pago aparece como em atraso, e a observação do serviço fica
  visível no cartão.

## [0.37.0] - 2026-12-04

### Added

- Cobranças → Conciliar extrato: lê o OFX do banco no navegador, sugere a cobrança de cada
  entrada e dá baixa só no que for confirmado. Só valor exato vira sugestão, e a pré-marcação
  exige nome ou CPF/CNPJ do pagador, data coerente e nenhum concorrente.
- Pagamento já registrado não é sugerido de novo, e o servidor confere valor e situação de cada
  cobrança antes da baixa.

## [0.36.0] - 2026-12-04

### Added

- Cadastro do cliente com CPF/CNPJ (dígitos verificadores conferidos), responsável e endereço de
  faturamento, exibidos na ficha.

### Fixed

- Calendários com linhas ARIA, navegação por setas, nome de dia legível e foco devolvido ao
  campo ao escolher ou fechar.
- Botão de notificações com nome acessível coerente com o selo visível.
- O seletor de período rola acima da navegação fixa no celular.

## [0.35.0] - 2026-12-04

### Added

- Intervalo personalizado no painel, com seletor acessível por teclado.
- Links extras e rótulos padronizados na ficha do cliente.

## [0.34.1] - 2026-12-04

### Fixed

- A calculadora de comissão fica mais rígida, e a entrada não pode se sobrepor ao primeiro
  ciclo.

## [0.34.0] - 2026-12-04

### Added

- Entrada opcional ao aplicar um serviço e calculadora de comissão sobre o excedente.

### Changed

- Campos de texto crescem com o conteúdo, e o botão de acessibilidade não cobre mais ações.

## [0.33.1] - 2026-12-04

### Fixed

- O preenchimento automático do navegador não troca mais o nome do cliente pelo do usuário.

## [0.33.0] - 2026-12-03

### Added

- Ao receber uma cobrança, dá para registrar um valor adicional (comissão, bônus, reembolso)
  como receita própria ou repasse. Ele vira um lançamento à parte, já pago e ligado à cobrança de
  origem; a cobrança quitada não muda (ADR-0030).
- A central de alertas mostra os avisos de comprovante.

## [0.32.0] - 2026-12-03

### Added

- A foto de perfil aparece no botão do perfil, no topo de todas as telas; sem foto continuam as
  iniciais.

## [0.31.1] - 2026-12-03

### Removed

- Função `convert_manual_alert_to_expense`, helpers, tipos, mensagens e regras CSS sem uso.

## [0.31.0] - 2026-12-03

### Added

- A baixa de despesa pergunta a forma de pagamento, e a despesa paga a mostra. As formas são as
  mesmas das cobranças.

### Changed

- Seletor de arquivo em português no comprovante, na nota fiscal, na baixa de despesa e na foto
  de perfil.

## [0.30.1] - 2026-12-03

### Fixed

- Seções do perfil e das configurações não passam mais da largura do celular.

## [0.30.0] - 2026-12-03

### Added

- Central de alertas com um único "Criar": lembrete, despesa ou cobrança.
- Nota fiscal opcional ao pagar despesa, inclusive pela central.
- Lembretes da ficha do cliente podem ser resolvidos e excluídos ali.

### Changed

- "Transformar em despesa" sai da interface, e a edição do lembrete não mexe em valores.
- Calendário inteiro dentro dos diálogos e ações da central com a mesma largura.

## [0.29.0] - 2026-12-02

### Security

- Funções privilegiadas filtram pelo workspace antes de travar a linha; id de outro workspace
  responde como inexistente.
- CSP com nonce por pedido, sem `'unsafe-inline'` em `script-src`.
- A importação recusa `.xlsx` que descompacta além de 64 MB.
- Testes pgTAP de isolamento entre workspaces para as funções que não tinham.
- Política de segurança com canal de relato privado e riscos residuais.

## [0.28.0] - 2026-12-02

### Added

- Troca e remoção da foto de perfil, em bucket privado com acesso só do próprio usuário.

## [0.27.0] - 2026-12-02

### Added

- Lembretes viram despesa pelo mesmo formulário de despesa, numa única operação no banco
  (ADR-0029).

### Fixed

- As listas dos seletores passam por cima do restante da página e cabem na tela.

## [0.26.1] - 2026-12-02

### Fixed

- A troca de senha aceita a sessão recém-aberta por link de e-mail (recuperação, código ou link
  mágico) quando o cookie assinado não existe.

## [0.26.0] - 2026-12-02

### Changed

- Agenda recorrente sem lacunas: cancelar, pausar, retomar ou quitar fora de ordem não deixa
  serviço ativo sem cobrança (ADR-0028).
- Cobranças pagas ficam imutáveis também pela API.
- WhatsApp em lotes seguros, com o token da Meta no Vault.
- Listas completas e resolução atômica de lembretes.

### Security

- A troca de senha sem a senha atual exige recuperação recente.

## [0.25.3] - 2026-12-01

### Fixed

- Lembrete por WhatsApp sem confirmação da Meta não é reenviado.

### Removed

- Quitação em lote sem uso na API, que não agendava o próximo ciclo.

## [0.25.2] - 2026-12-01

### Fixed

- Cobranças de serviço e despesas mensais mantêm o vencimento dos dias 29, 30 e 31 depois de um
  mês curto; remarcar a data recomeça a série no novo dia (ADR-0027). Vencimentos existentes não
  mudam.

## [0.25.1] - 2026-12-01

### Fixed

- Lembretes recorrentes mantêm o dia original, e adiar não desloca a série.
- A limpeza do workspace cobre empresas, marcas e lembretes.
- Transferir ou consolidar cliente leva lembretes e histórico do WhatsApp.
- A importação aceita CSV do Excel em português, e o modelo volta a ser publicado.
- A busca aceita vírgula, parênteses e aspas.
- O WhatsApp não mistura workspaces e não abandona envios depois de uma falha.

## [0.25.0] - 2026-12-01

### Added

- Novas repetições de lembrete: a cada 2 semanas, 2, 3 e 6 meses.
- Lembretes avulsos podem ser editados e excluídos na central de alertas.
- A ficha do cliente lista os lembretes dele e permite criar um novo já vinculado.

### Changed

- Alertas e reajustes abrem e destacam o registro certo.
- Lembretes pelo WhatsApp viraram um painel recolhido no fim da ficha.

## [0.24.1] - 2026-12-01

### Security

- `cross-spawn` atualizado para 7.1.2.

## [0.24.0] - 2026-12-01

### Fixed

- A imagem de cabeçalho dos lembretes do WhatsApp é publicada em endereço https.

## [0.23.0] - 2026-11-23

### Changed

- Assistente: em telas largas o painel abre ao lado e empurra a página, como o painel lateral de
  uma extensão, sem cobrir o conteúdo. Ele não fecha ao clicar fora, só pelo X ou pelo botão do
  topo, e continua aberto, com a conversa, ao trocar de tela. Em telas menores, flutua sobre a
  página. O modo expandido divide melhor a tela.

## [0.22.0] - 2026-11-23

### Added

- Assistente com IA no topo do sistema: chat em streaming que consulta cobranças e o resumo do mês
  por ferramentas e só cria lembretes depois de aprovação na tela. Funciona no modo visitante, com
  dados fictícios (ADR-0026).
- Histórico de conversas guardado só no navegador, com nova conversa, limpar conversa, apagar
  histórico e painel expansível. Sair da conta apaga o histórico.
- Feedback simples em cada resposta (copiar, gostei, não gostei com motivo) e indicador de
  carregamento que acompanha a etapa em andamento.
- Cartão de aprovação com a lista de clientes, valores, dias de atraso e total.
- Contas reais ficam com um aviso amigável de "em desenvolvimento · fase de testes" e o convite para
  experimentar no modo visitante; nenhum dado real é enviado a provedores de IA.

### Changed

- WhatsApp: a tela deixa claro que o campo pede o nome do modelo aprovado na Meta, mostra o texto
  para copiar e a prévia de cada aviso; cobranças do mesmo cliente com o mesmo vencimento saem em
  uma só mensagem, com os serviços listados e o valor somado. Novo guia em
  `docs/whatsapp-setup.md`.
- Configurações: abas agrupadas em "Minha conta" (mesma página, sem recarregar) e "Empresa"
  (Empresa, WhatsApp e Histórico).

### Added

- Comprovante de pagamento opcional ao receber uma cobrança; fica no painel da cobrança paga, com
  acesso privado (ADR-0025).
- Cartões de cliente mostram o tempo de parceria desde o primeiro pagamento, ou "Aguardando 1º
  pagamento".
- Lembretes de cobrança pelo WhatsApp (API oficial da Meta): todo dia às 9h o sistema avisa as
  cobranças pendentes dos clientes ativados, com o nome do contato, valor, vencimento e chave PIX.
  Antes, no dia e depois do vencimento, com histórico de entrega e leitura (ADR-0024).
- Configurações → WhatsApp para conta, templates e dias de antecedência/atraso; ficha do cliente
  com opt-in, nome na mensagem e WhatsApp de cobrança.

## [0.21.1] - 2026-11-15

### Fixed

- Datas e horas de pagamentos, notas fiscais, histórico e importação aparecem no fuso do workspace
  (antes um pagamento das 22h30 de Brasília aparecia no dia seguinte).
- O calendário dos campos de data não marca mais "amanhã" como hoje depois das 21h.
- Notas fiscais aparecem no histórico da ficha do cliente.
- Anexar/baixar/excluir nota e registrar motivo de atraso na ficha continuam na ficha.
- Pagar despesa mensal pelos alertas avisa que a próxima ocorrência será criada.
- A mensagem de pagamento não promete próximo ciclo para cobrança avulsa.

### Removed

- Action interna sem uso que alterava a agenda do serviço sem mover a cobrança pendente.

## [0.21.0] - 2026-11-15

### Added

- Data do pagamento ao receber cobrança ou pagar despesa, já preenchida com hoje; a receita e o
  custo caem no mês em que o dinheiro de fato entrou ou saiu (ADR-0023).
- "Receber vencidas" na ficha do cliente quita de uma vez as cobranças vencidas listadas.
- Despesa a pagar pode ser editada (descrição, valor, vencimento, categoria e observações).
- A edição da cobrança permite trocar a empresa/marca do cliente.

### Changed

- Login e cadastro mais limpos: o painel lateral mostra só a marca, uma animação leve em SVG e uma
  frase.
- Pagar despesa usa um diálogo próprio, como o de receber cobrança.

### Fixed

- As observações da despesa passam a aparecer nos detalhes.

## [0.20.0] - 2026-11-15

### Added

- Cobrança pendente pode ser editada (descrição, vencimento, valores, natureza do adicional e
  observações) pelo botão "Editar" nos detalhes, em Cobranças e na ficha do cliente.
- A central de alertas quita cobranças ("Receber") e despesas ("Pagar") direto na linha, com a
  mesma confirmação das listas de origem.

### Fixed

- Remarcar a cobrança do ciclo atual move o próximo vencimento do serviço, e editar o próximo
  vencimento do serviço move a cobrança pendente; antes as duas datas divergiam (ADR-0022).
- As observações da cobrança passam a aparecer nos detalhes.

### Security

- Next.js 16.4.6, zod 4.6.7 e undici 8.12.4 corrigem os avisos altos e críticos que derrubavam
  `npm run security:audit`; a exceção do `braces`, que deixou de aparecer, foi removida.

### Changed

- Dependências de produção e de desenvolvimento atualizadas (React 19.3.1, Supabase JS 2.118.0,
  Playwright 1.65.0, Vitest 5.1.0 e demais correções) e actions do CI (`setup-node` 7.1.0,
  `upload-artifact` 7.0.2).

## [0.19.0] - 2026-10-11

### Changed

- Quem recusa o convite de doação vê um coração de agradecimento no lugar do potinho, que
  continua na página de apoio.

### Fixed

- A página inicial não rolava no celular: ela ficava travada na altura da tela e o painel de
  resumo, abaixo do título, ficava cortado. A tela única agora só vale em janelas largas e altas.
- O link no topo de `/apoiar` levava à página inicial mesmo para quem estava dentro do sistema.
  Com conta aberta ou como visitante, ele agora volta ao painel.

## [0.18.0] - 2026-10-10

### Added

- Convite de doação: cartão dispensável no rodapé do menu e janela em duas etapas que abre sozinha
  uma única vez, a partir da quinta visita, com os botões travados por dois segundos. Dispensar o
  cartão abre a janela mais uma vez e o esconde; ele volta depois de sair da conta. Não aparece no
  modo visitante. A contagem de visitas fica só no navegador.
- Agradecimento em `/apoiar` ao copiar o código Pix, animações na página e no convite, e o item
  “Apoiar o Fate Light” no menu da conta.

## [0.17.0] - 2026-10-10

### Added

- Página pública `/apoiar`, com link no rodapé da página inicial: doação voluntária por Pix ao
  desenvolvedor, com valor sugerido ou livre, QR Code e código para copiar. O código é gerado no
  navegador; o sistema não registra a doação nem fica sabendo quem doou.

## [0.16.0] - 2026-10-10

### Added

- Histórico de cobranças na ficha do cliente: tudo o que já foi cobrado dele (pago, pendente e
  cancelado), com filtros por situação e ano e o total recebido no recorte.

### Fixed

- Serviço recorrente ativo que ficou sem cobrança pendente não voltava ao ciclo: salvar o
  serviço com o próximo vencimento agora repõe a cobrança que falta, sem duplicar.

## [0.15.0] - 2026-10-09

### Changed

- Durante o carregamento das telas do sistema, o menu lateral e a barra do topo continuam no
  lugar e utilizáveis; só a área de conteúdo espera.
- Nova animação de carregamento: o mascote pula, fecha os olhos no ar, achata ao cair e tem
  sombra que encolhe com o salto.

## [0.14.1] - 2026-10-09

### Added

- No diálogo "Adicionar à agenda", cada alerta tem "Abrir no Google" para levar um por vez,
  sem arquivo.

### Fixed

- Arquivo de agenda mais compatível: linhas dobradas em 75 bytes, como a norma exige, e sem o
  campo METHOD, que alguns importadores recusam.

## [0.14.0] - 2026-10-09

### Added

- "Adicionar à agenda" na central de alertas: escolha vários alertas e baixe um arquivo de
  agenda (.ics) para importar no Google Agenda. Reimportar não duplica eventos, e o que já foi
  levado fica marcado como "Na agenda" neste navegador.

### Changed

- O botão "Antecedência" da central passa a se chamar "Config. alertas".

## [0.13.0] - 2026-10-09

### Added

- A quantidade de parcelas de um serviço de cobrança única pode ser alterada na edição enquanto
  nenhuma parcela foi paga; depois do primeiro pagamento o campo fica travado.

## [0.12.1] - 2026-10-08

### Changed

- Resumo do serviço mostra o preço promocional em destaque e o valor que vem depois; em
  cobrança única parcelada, a fatia de cada parcela e o total.
- Parcelas ficam à vista ao criar um serviço de cobrança única, fora do bloco recolhido.
- O cartão do serviço perdeu o atalho "Cobrança": a avulsa já tem painel próprio na ficha.

### Fixed

- Desligar o lembrete de reajuste ao editar um serviço mantinha "Revisar preço em…": a edição
  não atualizava a data da revisão. Ligar o lembrete na edição também passa a agendá-la.

## [0.12.0] - 2026-10-08

### Added

- Lembretes podem ser vinculados a um cliente e repetir toda semana, todo mês ou todo ano. Ao
  resolver um lembrete que se repete, a próxima ocorrência é agendada sozinha, a partir da data
  original.

### Fixed

- Lista do seletor de cliente abria atrás do campo seguinte dentro de um bloco recolhido.

### Security

- O guarda do modo visitante trata como ação qualquer destino com esquema que não seja http(s),
  e não só `javascript:` (alerta de code scanning).
- Dependências atualizadas: Supabase JS 2.117.2, Zod 4.6.5, Vitest 5.0.3, jsdom 30.1.2,
  PostCSS 8.5.29 e tipos do Node 24.19.1. A CLI do Supabase segue em 2.117.0: a 2.119 muda o
  formato dos tipos gerados e será adotada à parte.

## [0.11.0] - 2026-10-08

### Added

- Modo visitante: o login ganhou "Explorar como visitante", que abre o sistema com dados fictícios e
  somente leitura. Nada é gravado; qualquer tentativa de alterar mostra "Faça cadastro ou login para
  usar o sistema" (ADR-0021).
- Central de alertas com cartões que filtram por prazo (atrasados, esta semana, próximos e total),
  filtro por tipo e botão para limpar o filtro.
- Lembretes: atalhos de data na criação e "Adiar" para amanhã, 7 ou 30 dias.
- Antecedência dos alertas com valor personalizado, além das opções prontas.
- Domínio cancelado pode voltar a ser acompanhado.

### Changed

- Cobranças, despesas, domínios e alertas em lista compacta: uma linha por registro, a ação principal
  à vista e o restante nos detalhes ao abrir a linha.
- Receber uma cobrança confirma a forma de pagamento em um diálogo curto.
- Despesas: as pendentes sobem pelo vencimento mais próximo e as pagas ficam agrupadas abaixo.
- Onboarding refeito: só nome, empresa e aceites são obrigatórios; dados fiscais e preferências
  ficam recolhidos, com padrões definidos no servidor.
- Excluir a conta e excluir os dados da empresa pedem a frase de confirmação dentro do diálogo, e o
  servidor confere o que foi digitado.
- Perfil e configurações: abas em faixa rolável no celular e blocos com o mesmo cabeçalho.
- "Criar alerta avulso" passou a se chamar "Criar alerta"; em "Próximos" entra só o que vence depois
  de sete dias, para os cartões somarem o total sem sobreposição.
- Vermelho de estado um pouco mais escuro, para atingir contraste AA em texto pequeno.
- Catálogo de serviços filtra por situação com as mesmas pílulas das outras listas.

### Fixed

- Alertas de despesa e de domínio levavam à lista sem destacar o registro citado.
- O cadastro tratava o limite de envio de e-mails como erro nos dados informados.
- O link de recuperação de senha podia terminar no onboarding quando o cadastro estava pendente.
- Formato de data "AAAA-MM-DD" do onboarding era sempre recusado.
- Aviso de "ambiente local" exibido no onboarding em qualquer ambiente.
- E-mail longo invadia a coluna do telefone na ficha do cliente.
- Despesa sem cliente aparecia como "Cliente —" no painel.
- Filtro de situação do catálogo sem nome acessível e lista de fatos do serviço fora do padrão HTML.

## [0.10.1] - 2026-10-08

### Fixed

- Rótulo e marca de “opcional” colados no nome acessível dos campos.

### Changed

- Auditoria de dependências do CI com exceções explícitas e justificadas
  (`scripts/audit-dependencies.mjs`).

## [0.10.0] - 2026-10-08

### Added

- Validação própria dos formulários: o campo recusado ganha borda vermelha e mensagem logo abaixo,
  o primeiro erro recebe o foco e um aviso resume o que falta, no lugar do balão nativo do
  navegador. Vale para o que é barrado na tela e para o que o servidor recusa.
- Empresas e marcas informadas já no cadastro do cliente e gerenciadas em “Editar cliente”.
- Resumo de preço ao vivo no formulário de serviço, com os ajustes ativos à vista.
- Ícone de informação com a explicação do campo sob demanda, no lugar de textos fixos.

### Changed

- Formulários de serviço, cliente, cobrança, despesa, domínio, catálogo e empresa/marca refeitos em
  grade simétrica, com a mesma altura de controle e o mesmo painel de “novo registro”.
- Ficha do cliente mais enxuta: empresas/marcas viram um filtro em uma linha e as opções avançadas
  passam a ser uma lista de ações.
- Avisos de resultado empilham em um único lugar e saem da URL depois de exibidos.
- Login, cadastro, recuperação de senha, onboarding, perfil, configurações da empresa e alerta
  avulso passam a usar o mesmo retorno de erro; o login ganhou o botão de mostrar a senha.
- Barras de filtro das listas com o botão e a altura de controle padrão.

### Fixed

- Aplicar serviço travava sem aviso: “Início do serviço”, obrigatório, ficava dentro do bloco
  recolhido de personalização.
- O aviso de uma ação repetida em seguida (pagar duas cobranças, por exemplo) não aparecia.
- Data escolhida no calendário depois de uma digitação incompleta continuava bloqueando o envio, e
  o botão “Hoje” não atualizava quem dependia da data.
- Formulário dentro de formulário na edição do cliente (lançamentos de receita anterior).
- Link do cliente preenchido pela metade era descartado ao salvar, sem explicação.
- Desfazer o cliente escolhido pela digitação deixava as empresas/marcas dele disponíveis.
- Selo de status do catálogo sem estilo e percentuais exibidos com ponto em vez de vírgula.
- O atalho “Config. de alertas” levava à tela da empresa; a antecedência fica no perfil.

### Security

- Next.js e `eslint-config-next` atualizados para 16.3.8 e correções compatíveis do `npm audit`
  aplicadas. `braces` segue sem versão corrigida: a exceção, restrita ao lint, fica explícita
  em `scripts/audit-dependencies.mjs`, que passa a ser o gate de auditoria do CI.

## [0.8.6] - 2026-09-09

### Changed

- Login e cadastro com shell premium (vidro suave, showcase editorial e formulário limpo).
- Landing com cards do preview restaurados e um card amplo adicional.

## [0.8.5] - 2026-09-09

### Fixed

- Cobertura de testes do efeito de água da landing, restaurando o limiar de branches no CI.

## [0.8.4] - 2026-09-09

### Changed

- Login e cadastro mais limpos: textos longos removidos, benefícios em cards horizontais e layout
  sem scroll no desktop.
- Landing compacta em viewport fixa, com fundos leves e trilha de ondulação sob o cursor.

### Added

- Botões para mostrar/ocultar senha no cadastro.

## [0.8.3] - 2026-09-09

### Changed

- Landing e autenticação com visual mais maduro: badge promocional removido, cards do hero
  refinados e telas de login/cadastro com shell editorial menos infantil, mantendo a identidade
  leve da Fate Light.

## [0.8.2] - 2026-09-09

### Fixed

- Importação v3 isola serviços, cobranças e despesas por `client_entity_id`, permitindo o mesmo
  nome/data/valor em duas empresas do mesmo cliente sem colisão.
- Consolidação deixa `legal_name` nulo quando não há razão social confiável, em vez de copiar o
  nome do cliente de origem.

## [0.8.1] - 2026-09-09

### Fixed

- Consolidação preserva contatos e eventos históricos do cliente arquivado, mantendo valores,
  quantidade de cobranças e vínculos com serviços.
- Importação v3 cria empresas/marcas e relaciona serviços, cobranças, despesas e domínios dentro da
  mesma transação PostgreSQL, com rollback integral em caso de erro.
- Ficha do cliente abre o recorte completo da empresa/marca e alertas exibem o contexto
  `Cliente · Empresa` de forma consistente.

### Security

- `client_entities` passa a usar triggers de timestamp/autoria, auditoria operacional e grants de
  escrita por coluna; identificadores e campos de sistema não podem ser alterados pelo cliente.
- Índices compostos passam a cobrir as FKs de empresa/marca nos registros operacionais.

## [0.8.0] - 2026-09-09

### Added

- Empresas e marcas dentro do cliente (ADR-0020): um cliente comercial passa a comportar várias
  frentes — empresa, marca, projeto ou outro — sem duplicar cadastro. O vínculo é sempre opcional
  e o que não tem empresa continua valendo como geral.
- Seleção opcional de empresa/marca em serviços, cobranças, despesas e domínios, filtrada pelo
  cliente escolhido e oculta quando o cliente ainda não tem nenhuma.
- Consolidação de um cliente legado em empresa/marca de outro, com prévia de contagens e totais e
  confirmação pela frase CONSOLIDAR. Nenhum valor é recalculado e a origem fica arquivada.
- Card "Despesas nos próximos 7 dias" no dashboard e filtro real `due=next7` em `/despesas`.
- Contadores simétricos de clientes ativos e empresas/marcas ativas nas ações rápidas, com recorte
  `?view=entities` na lista de clientes.
- Coluna opcional na importação: linhas `empresa/marca` (ou `entidade`) criam empresas sob o cliente
  informado. A coluna `Empresa` continua significando nome fantasia nas linhas de cliente e
  planilhas antigas importam sem nenhuma mudança.

### Changed

- Painéis de alerta do dashboard redesenhados: borda suave, contagem como selo discreto, itens
  navegáveis com âncora para o registro e vazio compacto.
- "Próximos 7 dias" passa a se chamar "Cobranças nos próximos 7 dias", agora que existe o par de
  despesas.
- Cobranças, despesas, domínios e alertas exibem o contexto "Cliente · Empresa" quando o lançamento
  está vinculado a uma empresa/marca.

## [0.7.0] - 2026-09-09

### Added

- Máscara monetária bancária (`MoneyField`), percentual e inteiro com validação explícita.
- Cobrança criada na ficha do cliente; exclusão corretiva de registros já pagos (ADR-0019).
- Despesas mensais com recorrência idempotente e encerramento explícito da série.
- ADR-0019 e endurecimento de sync/revalidate nas superfícies financeiras.

### Changed

- Login autenticado leva ao Dashboard; Prettier removido do tooling/CI.
- Cobrança manual não vincula `client_service_id` e não avança a agenda automática.
- SoftSubmit removido; envio usa o estado real da Server Action.
- Dependências de produção alinhadas (inclui Next 16.3.4).

### Fixed

- Ficha dinâmica do cliente revalidada após baixa; falha de Storage após exclusão paga sinalizada.
- Percentual sem clamp silencioso; `aria-describedby` nos erros de campo.
- Jornada E2E autenticada estabilizada para a semântica da cobrança manual.

### Security

- Gates de qualidade, isolamento de banco e fluxo autenticado verdes na publicação.

## [0.6.1] - 2026-08-24

### Added

- Núcleo operacional com workspace isolado, clientes, serviços, cobranças, despesas, domínios,
  alertas, histórico, importação e documentos privados.
- Autenticação por senha e magic link, onboarding, perfil, acessibilidade, RLS e CI/CD.

### Changed

- Identidade do produto consolidada como Fate Light.

### Security

- Regras de isolamento por workspace, armazenamento privado e validação de dados protegidas por
  testes e gates de qualidade.
