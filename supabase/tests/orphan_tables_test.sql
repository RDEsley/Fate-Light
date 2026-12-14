begin;

select plan(1);

-- Tabela criada fora das migrations em produção e removida por
-- 20261214193453_drop_orphan_email_verification_status: não pode voltar ao schema exposto.
select hasnt_table(
  'public',
  'email_verification_status',
  'public.email_verification_status não existe'
);

select * from finish();
rollback;
