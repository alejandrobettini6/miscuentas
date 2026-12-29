-- OAuth buyer authorization: store only encrypted MP credentials and one-time state.
alter table public.mercadopago_credentials
  add column if not exists refresh_token_ciphertext text,
  add column if not exists refresh_token_iv text,
  add column if not exists expires_at timestamptz;

create table if not exists public.mercadopago_oauth_states (
  state_hash text primary key check (state_hash ~ '^[a-f0-9]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  return_url text not null,
  code_verifier text not null check (length(code_verifier) between 43 and 128),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.mercadopago_oauth_states enable row level security;
revoke all on public.mercadopago_oauth_states from PUBLIC, anon, authenticated;
grant all on public.mercadopago_oauth_states to service_role;

create or replace function public.save_mercadopago_oauth_connection(
  p_user_id uuid,
  p_account_id text,
  p_nickname text,
  p_token_ciphertext text,
  p_token_iv text,
  p_refresh_ciphertext text,
  p_refresh_iv text,
  p_expires_at timestamptz,
  p_connected_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' or p_user_id is null then
    raise exception 'No autorizado';
  end if;
  if p_account_id !~ '^[0-9]+$'
     or length(p_token_ciphertext) > 8192 or length(p_token_iv) > 64
     or length(p_refresh_ciphertext) > 8192 or length(p_refresh_iv) > 64
     or p_expires_at <= now() then
    raise exception 'Datos de vinculación inválidos';
  end if;

  insert into public.mercadopago_credentials(
    user_id, token_ciphertext, token_iv, refresh_token_ciphertext,
    refresh_token_iv, expires_at, updated_at
  ) values (
    p_user_id, p_token_ciphertext, p_token_iv, p_refresh_ciphertext,
    p_refresh_iv, p_expires_at, now()
  )
  on conflict (user_id) do update set
    token_ciphertext = excluded.token_ciphertext,
    token_iv = excluded.token_iv,
    refresh_token_ciphertext = excluded.refresh_token_ciphertext,
    refresh_token_iv = excluded.refresh_token_iv,
    expires_at = excluded.expires_at,
    updated_at = now();

  insert into public.mercadopago_connections(
    user_id, account_id, nickname, connected_at, last_synced_at, updated_at
  ) values (
    p_user_id, p_account_id, p_nickname, p_connected_at, null, now()
  )
  on conflict (user_id) do update set
    account_id = excluded.account_id,
    nickname = excluded.nickname,
    connected_at = excluded.connected_at,
    last_synced_at = null,
    updated_at = now();
end;
$$;
revoke all on function public.save_mercadopago_oauth_connection(uuid, text, text, text, text, text, text, timestamptz, timestamptz)
  from PUBLIC, anon, authenticated;
grant execute on function public.save_mercadopago_oauth_connection(uuid, text, text, text, text, text, text, timestamptz, timestamptz)
  to service_role;

create or replace function public.update_mercadopago_oauth_tokens(
  p_user_id uuid,
  p_token_ciphertext text,
  p_token_iv text,
  p_refresh_ciphertext text,
  p_refresh_iv text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' or p_user_id is null or p_expires_at <= now() then
    raise exception 'No autorizado';
  end if;
  update public.mercadopago_credentials set
    token_ciphertext = p_token_ciphertext,
    token_iv = p_token_iv,
    refresh_token_ciphertext = p_refresh_ciphertext,
    refresh_token_iv = p_refresh_iv,
    expires_at = p_expires_at,
    updated_at = now()
  where user_id = p_user_id;
  if not found then raise exception 'Vinculación inexistente'; end if;
end;
$$;
revoke all on function public.update_mercadopago_oauth_tokens(uuid, text, text, text, text, timestamptz)
  from PUBLIC, anon, authenticated;
grant execute on function public.update_mercadopago_oauth_tokens(uuid, text, text, text, text, timestamptz)
  to service_role;
