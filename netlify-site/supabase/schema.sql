-- APK Update Server — Supabase (Postgres) schema
-- Run this in Supabase Dashboard -> SQL Editor.
-- Replaces sql/schema.sql (MySQL). Auth/admin accounts are handled by
-- Supabase Auth (auth.users) instead of a custom "admins" table.

-- ------------------------------------------------------------
-- Table: updates  (each row = one version of the APK)
-- ------------------------------------------------------------
create table if not exists public.updates (
  id                bigint generated always as identity primary key,
  version_name      varchar(50) not null,
  version_code      integer not null,
  minimum_version   integer not null default 0,
  package_name      varchar(150),
  release_notes     text,
  channel           text not null default 'stable' check (channel in ('stable','beta')),
  apk_file          varchar(255) not null,        -- object path inside the "apks" storage bucket
  apk_size          bigint not null default 0,    -- bytes
  sha256            char(64) not null,
  mirror_url        varchar(500),
  published         boolean not null default false,
  force_update      boolean not null default false,
  active            boolean not null default true, -- false = soft-deleted / rolled back
  downloads         integer not null default 0,
  created_at        timestamptz not null default now()
);

create index if not exists idx_updates_version_code on public.updates (version_code);
create index if not exists idx_updates_published_active on public.updates (published, active);
create index if not exists idx_updates_channel on public.updates (channel);

-- ------------------------------------------------------------
-- Table: settings  (key/value store for site + API config)
-- ------------------------------------------------------------
create table if not exists public.settings (
  setting_key   varchar(100) primary key,
  setting_value text
);

insert into public.settings (setting_key, setting_value) values
  ('site_name', 'APK Update Server'),
  ('maintenance_mode', '0'),
  ('maintenance_message', 'We are currently performing maintenance. Please check back soon.'),
  ('api_token', ''),
  ('rate_limit_per_minute', '30'),
  ('active_channel_default', 'stable')
on conflict (setting_key) do nothing;

-- Public-safe subset of settings, exposed to anon so index.html can show
-- the site name without granting SELECT on the whole settings table
-- (which holds the api_token).
create or replace view public.public_settings as
select setting_key, setting_value
from public.settings
where setting_key in ('site_name', 'maintenance_mode', 'maintenance_message');

-- ------------------------------------------------------------
-- Table: download_logs  (for statistics / daily download counts)
-- ------------------------------------------------------------
create table if not exists public.download_logs (
  id           bigint generated always as identity primary key,
  update_id    bigint not null references public.updates (id) on delete cascade,
  ip_address   varchar(45),
  user_agent   varchar(255),
  bytes_sent   bigint not null default 0,
  completed    boolean not null default false,
  created_at   timestamptz not null default now()
);

create index if not exists idx_download_logs_update_id on public.download_logs (update_id);
create index if not exists idx_download_logs_created_at on public.download_logs (created_at);

-- ------------------------------------------------------------
-- Table: rate_limits  (simple fixed-window limiter for the update-api
-- edge function, replaces the file-based limiter in includes/functions.php)
-- ------------------------------------------------------------
create table if not exists public.rate_limits (
  rl_key        text primary key,   -- e.g. "api_update:<ip>"
  window_start  timestamptz not null default now(),
  request_count integer not null default 0
);

-- ------------------------------------------------------------
-- Row Level Security
-- ------------------------------------------------------------
alter table public.updates enable row level security;
alter table public.settings enable row level security;
alter table public.download_logs enable row level security;
alter table public.rate_limits enable row level security;

-- updates: anyone can read published+active rows (needed for index.html);
-- only authenticated (admin) users can do everything else.
drop policy if exists "public read published updates" on public.updates;
create policy "public read published updates" on public.updates
  for select to anon, authenticated
  using (published = true and active = true);

drop policy if exists "admins manage updates" on public.updates;
create policy "admins manage updates" on public.updates
  for all to authenticated
  using (true) with check (true);

-- settings: authenticated-only. (Public reads go through the
-- public_settings view above instead.)
drop policy if exists "admins manage settings" on public.settings;
create policy "admins manage settings" on public.settings
  for all to authenticated
  using (true) with check (true);

-- download_logs: authenticated-only (admin stats page). The download
-- edge function itself uses the service-role key and bypasses RLS.
drop policy if exists "admins read download logs" on public.download_logs;
create policy "admins read download logs" on public.download_logs
  for select to authenticated
  using (true);

grant select on public.public_settings to anon, authenticated;

-- ------------------------------------------------------------
-- Storage bucket for APK binaries
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('apks', 'apks', false)
on conflict (id) do nothing;

-- Only authenticated (admin) users can write. No SELECT/read policy is
-- granted at all — the bucket stays fully private, mirroring the
-- uploads/apk/.htaccess lock in the PHP version. Downloads only ever go
-- through the "download" edge function, which uses the service-role key.
drop policy if exists "admins upload apks" on storage.objects;
create policy "admins upload apks" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'apks');

drop policy if exists "admins manage apk objects" on storage.objects;
create policy "admins manage apk objects" on storage.objects
  for all to authenticated
  using (bucket_id = 'apks');
