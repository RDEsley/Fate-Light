-- ADR-0028 (D-08): o token da Meta sai do texto simples e vai para o Supabase Vault.
--
-- O schema privado e a falta de grants já impediam a leitura pela API, mas um dump do banco
-- (backup, cópia para suporte) expunha o token de cada workspace. No Vault ele fica cifrado em
-- repouso; a tabela guarda só o identificador do segredo. Só funções security definer do
-- sistema leem o valor decifrado, no instante do envio.

alter table private.whatsapp_credentials add column secret_id uuid;

do $$
declare
  v_row record;
begin
  for v_row in
    select credential.workspace_id, credential.access_token
    from private.whatsapp_credentials as credential
  loop
    update private.whatsapp_credentials
    set secret_id = vault.create_secret(
      v_row.access_token, null, 'Token da Meta (WhatsApp) de um workspace'
    )
    where workspace_id = v_row.workspace_id;
  end loop;
end;
$$;

alter table private.whatsapp_credentials drop column access_token;
alter table private.whatsapp_credentials alter column secret_id set not null;
alter table private.whatsapp_credentials
  add constraint whatsapp_credentials_secret_unique unique (secret_id);

-- Remover o token apaga o segredo. Se o papel não puder apagar no Vault, o valor é sobrescrito:
-- de um jeito ou de outro, o token deixa de existir.
create function private.discard_whatsapp_secret(p_secret_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_secret_id is null then
    return;
  end if;
  begin
    delete from vault.secrets where id = p_secret_id;
  exception when insufficient_privilege then
    perform vault.update_secret(p_secret_id, 'removed');
  end;
end;
$$;

revoke all on function private.discard_whatsapp_secret(uuid)
  from public, anon, authenticated, service_role;

create function private.discard_whatsapp_credential_secret()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.discard_whatsapp_secret(old.secret_id);
  return old;
end;
$$;

revoke all on function private.discard_whatsapp_credential_secret()
  from public, anon, authenticated, service_role;

-- Vale também para a exclusão em cascata do workspace.
create trigger whatsapp_credentials_discard_secret
after delete on private.whatsapp_credentials
for each row execute function private.discard_whatsapp_credential_secret();

create or replace function public.set_whatsapp_access_token(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
  v_secret_id uuid;
  v_token text := btrim(coalesce(p_token, ''));
begin
  select member.workspace_id
  into v_workspace_id
  from public.workspace_members as member
  where member.user_id = (select auth.uid())
    and member.role = 'owner'
    and member.status = 'active';

  if v_workspace_id is null
    or not (select private.is_active_workspace_owner(v_workspace_id)) then
    raise insufficient_privilege using message = 'active workspace owner required';
  end if;

  select credential.secret_id
  into v_secret_id
  from private.whatsapp_credentials as credential
  where credential.workspace_id = v_workspace_id
  for update;

  if v_token = '' then
    delete from private.whatsapp_credentials where workspace_id = v_workspace_id;
    return false;
  end if;

  if char_length(v_token) not between 20 and 1024 then
    raise check_violation using message = 'invalid whatsapp access token';
  end if;

  if v_secret_id is null then
    insert into private.whatsapp_credentials (workspace_id, secret_id)
    values (
      v_workspace_id,
      vault.create_secret(v_token, null, 'Token da Meta (WhatsApp) de um workspace')
    );
  else
    perform vault.update_secret(v_secret_id, v_token);
    update private.whatsapp_credentials
    set updated_at = statement_timestamp()
    where workspace_id = v_workspace_id;
  end if;

  return true;
end;
$$;

comment on table private.whatsapp_credentials is
  'Referência ao token da Meta guardado cifrado no Supabase Vault; o valor nunca fica nesta tabela.';
