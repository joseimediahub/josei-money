-- JOsei Money database. Paste all of this into Supabase → SQL Editor → New query → Run.
-- Every table is locked so each signed-in person can only see and change their own rows.

-- 1. Your money data (one row per person, the whole app state as JSON)
create table if not exists public.ledgers (
  user_id    uuid primary key references auth.users on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.ledgers enable row level security;
drop policy if exists "own ledger" on public.ledgers;
create policy "own ledger" on public.ledgers
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 2. Inbox: SMS alerts sent in by the iPhone Shortcut, waiting to be confirmed in the app
create table if not exists public.inbox (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users on delete cascade,
  text       text not null check (char_length(text) <= 2000),
  created_at timestamptz not null default now(),
  processed  boolean not null default false
);
create index if not exists inbox_user_open on public.inbox (user_id) where not processed;
alter table public.inbox enable row level security;
drop policy if exists "read own inbox" on public.inbox;
drop policy if exists "update own inbox" on public.inbox;
drop policy if exists "delete own inbox" on public.inbox;
create policy "read own inbox"   on public.inbox for select using (auth.uid() = user_id);
create policy "update own inbox" on public.inbox for update using (auth.uid() = user_id);
create policy "delete own inbox" on public.inbox for delete using (auth.uid() = user_id);
-- (No insert policy: only the `inbox` edge function adds rows, using the service key.)

-- 3. Shortcut keys: only a SHA-256 hash of each key is stored
create table if not exists public.inbox_keys (
  key_hash   text primary key,
  user_id    uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.inbox_keys enable row level security;
drop policy if exists "own keys" on public.inbox_keys;
create policy "own keys" on public.inbox_keys
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 4. Access rights. Newer Supabase projects do not give the app these automatically, and without them
--    every sync is refused. Row-level security above still limits each person to their own rows.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.ledgers, public.inbox, public.inbox_keys to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
revoke truncate on public.ledgers, public.inbox, public.inbox_keys from anon, authenticated;

-- 5. Called every two days by .github/workflows/keep-awake.yml so the free project isn't paused. Returns only the time.
create or replace function public.keep_awake() returns timestamptz language sql stable set search_path = '' as 'select now()';
grant execute on function public.keep_awake() to anon;

-- Tidy-up: delete confirmed inbox messages older than 30 days (run any time)
-- delete from public.inbox where processed and created_at < now() - interval '30 days';
