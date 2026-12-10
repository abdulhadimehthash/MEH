-- Reference migration for public.env_vars (table already exists in Supabase)
create table if not exists public.env_vars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null,
  value text not null default '',
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, key)
);

alter table public.env_vars enable row level security;

create policy "own env_vars" on public.env_vars
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
