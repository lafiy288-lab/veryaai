-- =============================================================
-- VEYRA AI — update 2: account settings, contact messages, admin.
-- Run once in Supabase → SQL Editor, AFTER schema.sql.
-- Safe to run more than once.
-- =============================================================

-- Admin flag. Only changeable here in SQL (users have no write access to it).
alter table public.profiles add column if not exists is_admin boolean not null default false;

-- Users may change ONLY their own full_name (column-level grant + row policy).
grant update (full_name) on public.profiles to authenticated;
drop policy if exists "update own name" on public.profiles;
create policy "update own name" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Contact form messages (written by the server function, read by admins).
create table if not exists public.contact_messages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users(id) on delete set null,
  name       text not null,
  email      text not null,
  subject    text not null default 'General question',
  message    text not null,
  handled    boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists contact_messages_email_created on public.contact_messages (email, created_at desc);
alter table public.contact_messages enable row level security;
grant select, insert, update, delete on public.contact_messages to service_role;

-- Make yourself admin AFTER you have signed up on the website
-- (replace the email, then run just this line):
-- update public.profiles set is_admin = true where email = 'YOUR-EMAIL@example.com';
