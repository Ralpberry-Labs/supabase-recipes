-- Recipe: multi-tenant teams (organizations) with roles.
-- Membership checks live in security definer helpers in a private schema to avoid
-- recursive policies and to keep policy queries fast.

create table public.teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_by  uuid not null default auth.uid() references auth.users (id),
  created_at  timestamptz not null default now()
);

create table public.team_members (
  team_id  uuid not null references public.teams (id) on delete cascade,
  user_id  uuid not null references auth.users (id) on delete cascade,
  role     text not null default 'member' check (role in ('owner', 'admin', 'member')),
  primary key (team_id, user_id)
);
create index team_members_user_id_idx on public.team_members (user_id);

create table public.projects (
  id          bigint generated always as identity primary key,
  team_id     uuid not null references public.teams (id) on delete cascade,
  name        text not null,
  created_at  timestamptz not null default now()
);
create index projects_team_id_idx on public.projects (team_id);

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.projects enable row level security;

grant select, insert, update, delete on public.teams, public.team_members, public.projects to authenticated;

-- Helpers ----------------------------------------------------------------------
create schema if not exists private;

create function private.is_team_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members m
    where m.team_id = p_team_id and m.user_id = (select auth.uid())
  );
$$;

create function private.has_team_role(p_team_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members m
    where m.team_id = p_team_id
      and m.user_id = (select auth.uid())
      and m.role = any (p_roles)
  );
$$;

grant usage on schema private to authenticated;
grant execute on function private.is_team_member(uuid), private.has_team_role(uuid, text[]) to authenticated;

-- The creator becomes the owner automatically.
create function private.add_team_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.team_members (team_id, user_id, role)
  values (new.id, new.created_by, 'owner');
  return new;
end;
$$;

create trigger on_team_created
  after insert on public.teams
  for each row execute function private.add_team_owner();

-- Policies: teams ----------------------------------------------------------------
create policy "Members can view their teams"
  on public.teams for select to authenticated
  using ((select private.is_team_member(id)) or created_by = (select auth.uid()));

create policy "Users can create teams they own"
  on public.teams for insert to authenticated
  with check (created_by = (select auth.uid()));

create policy "Owners and admins can rename teams"
  on public.teams for update to authenticated
  using ((select private.has_team_role(id, array['owner', 'admin'])))
  with check ((select private.has_team_role(id, array['owner', 'admin'])));

create policy "Owners can delete teams"
  on public.teams for delete to authenticated
  using ((select private.has_team_role(id, array['owner'])));

-- Policies: team_members -------------------------------------------------------------
create policy "Members can see who is in their teams"
  on public.team_members for select to authenticated
  using ((select private.is_team_member(team_id)));

create policy "Owners and admins can add members"
  on public.team_members for insert to authenticated
  with check (
    (select private.has_team_role(team_id, array['owner', 'admin']))
    and role <> 'owner'
  );

create policy "Owners and admins can remove members, anyone can leave"
  on public.team_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.has_team_role(team_id, array['owner', 'admin']))
  );

-- Policies: projects -------------------------------------------------------------------
create policy "Members can read team projects"
  on public.projects for select to authenticated
  using ((select private.is_team_member(team_id)));

create policy "Members can create team projects"
  on public.projects for insert to authenticated
  with check ((select private.is_team_member(team_id)));

create policy "Admins can update team projects"
  on public.projects for update to authenticated
  using ((select private.has_team_role(team_id, array['owner', 'admin'])))
  with check ((select private.has_team_role(team_id, array['owner', 'admin'])));

create policy "Admins can delete team projects"
  on public.projects for delete to authenticated
  using ((select private.has_team_role(team_id, array['owner', 'admin'])));
