-- Recipe: private Realtime channels per team (Broadcast and Presence).
-- Clients join topic 'team:<team uuid>' with { config: { private: true } }.
-- RLS is already enabled on realtime.messages: do not run ALTER TABLE on it.

-- Parse 'team:<uuid>' safely: returns null instead of raising on other topics.
create function private.team_id_from_topic(p_topic text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_topic ~ '^team:[0-9a-fA-F-]{36}$' then substring(p_topic from 6)::uuid
  end;
$$;

grant execute on function private.team_id_from_topic(text) to authenticated;

create policy "Team members can receive team broadcasts and presence"
  on realtime.messages for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select private.is_team_member(private.team_id_from_topic((select realtime.topic()))))
  );

create policy "Team members can send team broadcasts and presence"
  on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select private.is_team_member(private.team_id_from_topic((select realtime.topic()))))
  );

-- Postgres Changes: stream inserts/updates on todos to subscribed clients
-- (each client only receives rows its RLS policies allow).
alter publication supabase_realtime add table public.todos;
