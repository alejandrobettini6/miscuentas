-- Mercado Pago credential material is encrypted in the server and kept in a
-- table with RLS enabled and no client policies. Edge Functions use service role.
create table if not exists public.mercadopago_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  account_id text not null,
  nickname text,
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.mercadopago_connections enable row level security;
drop policy if exists mercadopago_connections_select_own on public.mercadopago_connections;
create policy mercadopago_connections_select_own
  on public.mercadopago_connections for select
  using (auth.uid() = user_id);
revoke all on public.mercadopago_connections from PUBLIC, anon, authenticated;
grant select on public.mercadopago_connections to authenticated;
grant all on public.mercadopago_connections to service_role;

create table if not exists public.mercadopago_credentials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token_ciphertext text not null,
  token_iv text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.mercadopago_credentials enable row level security;
revoke all on public.mercadopago_credentials from PUBLIC, anon, authenticated;
grant all on public.mercadopago_credentials to service_role;

create table if not exists public.mercadopago_pending_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_payment_id text not null,
  payment_method text not null check (payment_method in ('QR', 'TARJETA')),
  payment_type text,
  installments integer not null default 1 check (installments >= 1 and installments <= 48),
  installment_amount numeric(18, 6),
  total_amount numeric(18, 6),
  amount numeric(18, 6) not null check (amount > 0),
  currency public.currency_type not null,
  description text,
  paid_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected')),
  expense_id uuid references public.expenses(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider_payment_id),
  unique (expense_id)
);

create index if not exists mercadopago_pending_user_status_idx
  on public.mercadopago_pending_payments(user_id, status, paid_at desc);

alter table public.mercadopago_pending_payments enable row level security;
drop policy if exists mercadopago_pending_select_own on public.mercadopago_pending_payments;
create policy mercadopago_pending_select_own
  on public.mercadopago_pending_payments for select
  using (auth.uid() = user_id);
revoke all on public.mercadopago_pending_payments from PUBLIC, anon, authenticated;
grant select on public.mercadopago_pending_payments to authenticated;
grant all on public.mercadopago_pending_payments to service_role;

create or replace function public.save_mercadopago_connection(
  p_user_id uuid,
  p_account_id text,
  p_nickname text,
  p_token_ciphertext text,
  p_token_iv text,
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
  if p_account_id !~ '^[0-9]+$' or length(p_token_ciphertext) > 8192 or length(p_token_iv) > 64 then
    raise exception 'Datos de vinculación inválidos';
  end if;

  insert into public.mercadopago_credentials(user_id, token_ciphertext, token_iv, updated_at)
  values (p_user_id, p_token_ciphertext, p_token_iv, now())
  on conflict (user_id) do update
    set token_ciphertext = excluded.token_ciphertext,
        token_iv = excluded.token_iv,
        updated_at = now();

  insert into public.mercadopago_connections(
    user_id, account_id, nickname, connected_at, last_synced_at, updated_at
  ) values (
    p_user_id, p_account_id, p_nickname, p_connected_at, p_connected_at, now()
  )
  on conflict (user_id) do update
    set account_id = excluded.account_id,
        nickname = excluded.nickname,
        connected_at = excluded.connected_at,
        last_synced_at = excluded.last_synced_at,
        updated_at = now();
end;
$$;

revoke all on function public.save_mercadopago_connection(uuid, text, text, text, text, timestamptz)
  from PUBLIC, anon, authenticated;
grant execute on function public.save_mercadopago_connection(uuid, text, text, text, text, timestamptz)
  to service_role;

create or replace function public.disconnect_mercadopago(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' or p_user_id is null then
    raise exception 'No autorizado';
  end if;
  delete from public.mercadopago_credentials where user_id = p_user_id;
  delete from public.mercadopago_connections where user_id = p_user_id;
end;
$$;

revoke all on function public.disconnect_mercadopago(uuid) from PUBLIC, anon, authenticated;
grant execute on function public.disconnect_mercadopago(uuid) to service_role;
