-- Recipe: per-user rows ("each user sees only their own data").

create table public.todos (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) > 0),
  is_done     boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Index every column your policies filter on.
create index todos_user_id_idx on public.todos (user_id);

alter table public.todos enable row level security;

grant select, insert, update, delete on public.todos to authenticated;
-- No grant to anon: signed-out visitors cannot reach the table at all.

create policy "Users read their own todos"
  on public.todos for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users create their own todos"
  on public.todos for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users update their own todos"
  on public.todos for update
  to authenticated
  using ((select auth.uid()) = user_id)        -- which rows they may target
  with check ((select auth.uid()) = user_id);  -- what the row may look like after

create policy "Users delete their own todos"
  on public.todos for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- A view that respects the caller's RLS (Postgres 15+).
create view public.todo_stats
with (security_invoker = true)
as
  select user_id,
         count(*)                         as total,
         count(*) filter (where is_done)  as done
  from public.todos
  group by user_id;

grant select on public.todo_stats to authenticated;

-- An RPC callable as supabase.rpc('toggle_todo', { todo_id: 1 }).
-- security invoker (the default): RLS still applies inside the function.
create function public.toggle_todo(todo_id bigint)
returns public.todos
language sql
set search_path = ''
as $$
  update public.todos
     set is_done = not is_done
   where id = todo_id
  returning *;
$$;

revoke execute on function public.toggle_todo(bigint) from public, anon;
grant execute on function public.toggle_todo(bigint) to authenticated;
