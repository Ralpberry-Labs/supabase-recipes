-- Recipe: server-written data that users can only read.
-- Rows are inserted by a webhook (Edge Function with the secret key); users get read access only.

create table public.payments (
  id                 bigint generated always as identity primary key,
  user_id            uuid references auth.users (id) on delete set null,
  stripe_session_id  text not null unique,
  amount_total       bigint,
  created_at         timestamptz not null default now()
);
create index payments_user_id_idx on public.payments (user_id);

alter table public.payments enable row level security;

grant select on public.payments to authenticated;     -- read only
grant select, insert, update, delete on public.payments to service_role;

create policy "Users read their own payments"
  on public.payments for select to authenticated
  using ((select auth.uid()) = user_id);
