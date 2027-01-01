-- Payloads de Mercado Pago solo para pagos o cuentas de prueba.
-- Sirve para revisar después description, items, category_id y el resto del JSON.
-- No guarda Access Token, CVV ni número completo de tarjeta: la Edge Function
-- sanitiza el JSON antes de insertarlo.
-- Ejecutar en el SQL Editor de Supabase. No aplicar en producción hasta
-- desplegar mp-sync y mercadopago-sync de esta rama.

create table if not exists public.mp_test_payment_payloads (
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('mp-sync', 'mercadopago-sync')),
  provider_payment_id text not null check (char_length(provider_payment_id) between 1 and 50),
  external_id text not null check (char_length(external_id) between 1 and 120),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, source, provider_payment_id)
);

create index if not exists mp_test_payment_payloads_user_updated_idx
  on public.mp_test_payment_payloads (user_id, updated_at desc);

alter table public.mp_test_payment_payloads enable row level security;

drop policy if exists mp_test_payment_payloads_select_own on public.mp_test_payment_payloads;
create policy mp_test_payment_payloads_select_own
  on public.mp_test_payment_payloads for select
  using (auth.uid() = user_id);

revoke all on public.mp_test_payment_payloads from PUBLIC, anon, authenticated;
grant select on public.mp_test_payment_payloads to authenticated;
grant all on public.mp_test_payment_payloads to service_role;
