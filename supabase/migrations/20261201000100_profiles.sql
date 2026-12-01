-- Recipe: user profiles created automatically on sign-up.
-- auth.users is managed by Supabase Auth; keep app data in public.profiles.

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text unique check (char_length(username) between 3 and 32),
  full_name   text,
  avatar_url  text,
  updated_at  timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Grants decide which roles can reach the table at all; RLS decides which rows.
grant select on public.profiles to anon, authenticated;
grant update (username, full_name, avatar_url) on public.profiles to authenticated;

create policy "Profiles are viewable by everyone"
  on public.profiles for select
  to anon, authenticated
  using (true);

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Keep updated_at current on every update.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create the profile when a user signs up. security definer: runs as the owner,
-- because the signing-up user has no insert grant on profiles.
-- Lives in the unexposed "private" schema so it cannot be called over the API.
create schema if not exists private;

create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, full_name, avatar_url)
  values (
    new.id,
    new.raw_user_meta_data ->> 'username',
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
