-- ADR-0034: categorias de despesa criadas pelo usuário.
--
-- A categoria da despesa era uma lista fixa de nove códigos. Quem usa o Fate Light para outros
-- tipos de custo precisava jogar tudo em "Outros". A despesa passa a aceitar, além dos códigos,
-- um nome próprio, e o catálogo public.expense_categories (já existente, com RLS forçada e grants
-- por coluna) guarda esses nomes como opções do workspace.
--
-- A despesa guarda o texto, sem chave estrangeira para o catálogo: tirar uma opção da lista
-- (arquivar) não reescreve nem bloqueia o histórico de despesas que já a usam.

alter table public.expenses drop constraint expenses_category_check;

-- Nome próprio: sem espaço nas pontas, de 2 a 60 caracteres e sem começar como os códigos
-- internos (minúscula ASCII ou sublinhado). A interface sobe a primeira letra, então "hosting"
-- digitado vira "Hosting" e nunca se confunde com o código da categoria Hospedagem.
alter table public.expenses
  add constraint expenses_category_check check (
    category in (
      'tools', 'artificial_intelligence', 'agents', 'staff_contractors', 'domains',
      'hosting', 'software', 'marketing', 'other'
    )
    or (
      category = btrim(category)
      and char_length(category) between 2 and 60
      and category !~ '^[a-z_]'
    )
  );

-- O catálogo aceitava até 100 caracteres e qualquer início; passa a seguir a mesma regra.
alter table public.expense_categories
  add constraint expense_categories_name_format_check check (
    name = btrim(name)
    and char_length(name) between 2 and 60
    and name !~ '^[a-z_]'
  );

comment on column public.expenses.category is
  'Código de categoria padrão ou nome próprio do workspace (ADR-0034).';
