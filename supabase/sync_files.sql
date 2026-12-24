-- Tabel voor de versleutelde bestanden van Later en Sidequest (accounts en synchronisatie).
-- Eén keer uitvoeren in Supabase: SQL Editor > plakken > Run. Opnieuw uitvoeren kan geen kwaad.
create table if not exists public.sync_files (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  body text not null,
  etag text not null,
  updated_at timestamptz not null default now()
);

-- Niemand mag er van buitenaf bij: rijbeveiliging aan, zonder regels voor bezoekers.
alter table public.sync_files enable row level security;
revoke all on table public.sync_files from anon, authenticated;

-- Enkel de server van de app (met de geheime sleutel) mag lezen en schrijven.
grant select, insert, update, delete on table public.sync_files to service_role;
