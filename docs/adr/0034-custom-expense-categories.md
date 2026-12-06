# ADR-0034 — Categorias de despesa criadas pelo usuário

Status: aceita em 2026-12-06.

## Contexto

- A categoria da despesa era uma lista fixa de nove códigos (`expenses_category_check`). Quem
  registra custos fora dessa lista, como coworking, contabilidade ou viagens, só tinha "Outros",
  e o agrupamento por categoria perdia sentido.
- Texto totalmente livre resolveria a digitação, mas espalharia variações ("Coworking",
  "coworking ", "CoWorking") e enfraqueceria busca e agrupamento.
- O catálogo `public.expense_categories` já existia, com RLS forçada, grants por coluna,
  auditoria e arquivamento, mas não era usado.
- Cobranças não têm categoria e não passam a ter: cliente, serviço e descrição já as
  classificam. Só vale criar se surgir filtro ou relatório que dependa disso.

## Decisão

- `expenses.category` aceita os nove códigos ou um nome próprio: sem espaço nas pontas, de 2 a
  60 caracteres e sem começar com minúscula ASCII ou sublinhado, para nunca se confundir com um
  código. `expense_categories.name` segue a mesma regra.
- A interface usa um campo que lista as opções e aceita digitação. O texto é normalizado no
  cliente e no servidor: o rótulo de uma categoria padrão digitado ("hospedagem") vira o código
  (`hosting`); o resto ganha a primeira letra maiúscula e espaços simples.
- Ao salvar a despesa, um nome novo entra em `expense_categories`. Um nome que já existe na lista
  com outra grafia de maiúsculas é reaproveitado com a grafia salva.
- O "x" ao lado de uma categoria criada pelo usuário arquiva a opção (`active = false`,
  `archived_at`). As despesas guardam o texto, sem chave estrangeira, então o histórico não muda.
  O mesmo nome pode voltar à lista depois. As nove categorias padrão não têm "x".
- A importação por planilha continua mapeando categorias desconhecidas para "Outros".

## Consequências

- Despesas passam a aceitar categorias do negócio de cada workspace sem migração por categoria.
- A busca de despesas encontra o nome próprio direto na coluna; os padrões continuam guardados
  como código.
- Recorrência e cópias de despesa levam o texto como está, inclusive de categoria arquivada.
