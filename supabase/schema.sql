-- =============================================================
-- VEYRA AI — database schema (Supabase / Postgres)
-- Run this once in Supabase Dashboard → SQL Editor → New query.
-- =============================================================

-- ---------- Profiles: one row per user, holds credits & plan ----------
create table if not exists public.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  email              text,
  full_name          text,
  credits            integer not null default 0 check (credits >= 0),
  plan               text not null default 'free',
  stripe_customer_id text unique,
  created_at         timestamptz not null default now()
);

-- ---------- Generations: every image / video request ----------
create table if not exists public.generations (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  kind          text not null check (kind in ('image', 'video')),
  prompt        text not null,
  aspect        text not null default '1:1',
  model         text not null,
  cost          integer not null,
  status        text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  error         text,
  fal_status_url   text,
  fal_response_url text,
  storage_path  text,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);
create index if not exists generations_user_created on public.generations (user_id, created_at desc);

-- ---------- Stripe events already processed (idempotency) ----------
create table if not exists public.stripe_events (
  id         text primary key,
  created_at timestamptz not null default now()
);

-- ---------- Row Level Security ----------
alter table public.profiles      enable row level security;
alter table public.generations   enable row level security;
alter table public.stripe_events enable row level security;

-- Users can READ their own profile and generations. Nobody can write
-- from the browser: credits and generations are changed only by the
-- server functions (service role), so users cannot give themselves credits.
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "read own generations" on public.generations;
create policy "read own generations" on public.generations
  for select using (auth.uid() = user_id);

-- ---------- New user → create profile with free starter credits ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, credits)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''), 20);  -- 20 free credits
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Credit helpers (called only by server functions) ----------
-- Atomically spend credits. Returns the new balance, or NULL if not enough.
create or replace function public.spend_credits(p_user uuid, p_amount integer)
returns integer language plpgsql security definer set search_path = public as $$
declare new_balance integer;
begin
  update public.profiles
     set credits = credits - p_amount
   where id = p_user and credits >= p_amount
  returning credits into new_balance;
  return new_balance;
end $$;

create or replace function public.add_credits(p_user uuid, p_amount integer)
returns integer language plpgsql security definer set search_path = public as $$
declare new_balance integer;
begin
  update public.profiles set credits = credits + p_amount
   where id = p_user
  returning credits into new_balance;
  return new_balance;
end $$;

revoke all on function public.spend_credits(uuid, integer) from public, anon, authenticated;
revoke all on function public.add_credits(uuid, integer)   from public, anon, authenticated;

-- ---------- Table privileges ----------
-- Newer Supabase projects do not grant table access automatically.
-- Logged-in users may only READ (and RLS above limits them to their own rows).
-- Visitors who are not logged in (anon) get nothing.
-- The server functions (service_role) may read and write everything.
grant usage on schema public to authenticated, service_role;
grant select on public.profiles, public.generations to authenticated;
grant select, insert, update, delete on public.profiles, public.generations, public.stripe_events to service_role;
grant execute on function public.spend_credits(uuid, integer) to service_role;
grant execute on function public.add_credits(uuid, integer)   to service_role;

-- ---------- Storage: private bucket for finished images & videos ----------
insert into storage.buckets (id, name, public)
values ('creations', 'creations', false)
on conflict (id) do nothing;

-- Files are stored as  creations/<user_id>/<generation_id>.<ext>
-- A user can read only files inside their own folder.
drop policy if exists "read own creations" on storage.objects;
create policy "read own creations" on storage.objects
  for select using (
    bucket_id = 'creations'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
