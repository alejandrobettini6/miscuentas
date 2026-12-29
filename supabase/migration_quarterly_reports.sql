-- Reportes trimestrales de gastos. Ejecutar en el SQL Editor de Supabase.

alter table public.settings
  add column if not exists quarterly_report_day integer not null default 10
    check (quarterly_report_day between 1 and 28),
  add column if not exists quarterly_report_months integer[] not null default array[4, 7, 10, 1],
  add column if not exists ai_provider text not null default 'gemini'
    check (ai_provider in ('gemini', 'openai'));

create table if not exists public.quarterly_reports (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  quarter integer not null check (quarter between 1 and 4),
  period_start text not null,
  period_end text not null,
  generated_at timestamptz not null default now(),
  seen_at timestamptz null,
  payload jsonb not null,
  analysis jsonb not null,
  unique (user_id, year, quarter)
);

create index if not exists quarterly_reports_user_year_idx
  on public.quarterly_reports (user_id, year desc, quarter desc);

alter table public.quarterly_reports enable row level security;

drop policy if exists "quarterly_reports_select_own" on public.quarterly_reports;
create policy "quarterly_reports_select_own"
  on public.quarterly_reports for select
  using (auth.uid() = user_id);

drop policy if exists "quarterly_reports_insert_own" on public.quarterly_reports;
create policy "quarterly_reports_insert_own"
  on public.quarterly_reports for insert
  with check (auth.uid() = user_id);

drop policy if exists "quarterly_reports_update_own" on public.quarterly_reports;
create policy "quarterly_reports_update_own"
  on public.quarterly_reports for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "quarterly_reports_delete_own" on public.quarterly_reports;
create policy "quarterly_reports_delete_own"
  on public.quarterly_reports for delete
  using (auth.uid() = user_id);

create table if not exists public.ai_credentials (
  user_id uuid primary key references auth.users (id) on delete cascade,
  provider text not null check (provider in ('gemini', 'openai')),
  key_ciphertext text not null,
  key_iv text not null,
  updated_at timestamptz not null default now()
);

alter table public.ai_credentials enable row level security;
-- Sin policies de select/insert para el cliente: solo Edge Functions con service role.
