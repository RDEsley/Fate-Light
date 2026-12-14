-- Remove `public.email_verification_status`, tabela que existia só no banco de produção.
--
-- Nenhuma migration a cria: foi criada fora do histórico e ficou órfã. Estava vazia, com RLS
-- ligada e sem policies, sem grants para `anon`/`authenticated`, sem gatilhos e sem função que a
-- leia ou escreva; o app nunca a usou. Mantê-la só fazia o banco divergir das migrations (os
-- tipos gerados do projeto remoto traziam uma tabela que o ambiente local e o CI não têm).
--
-- `if exists`: no banco local e no CI a tabela nunca existiu, então a migration não faz nada lá.
--
-- Reversão (recria a estrutura como estava; não havia dados):
--   create table public.email_verification_status (
--     user_id uuid primary key references public.profiles(id) on delete cascade,
--     required boolean not null default false,
--     verified_at timestamptz,
--     updated_at timestamptz not null default now()
--   );
--   alter table public.email_verification_status enable row level security;

drop table if exists public.email_verification_status;
