-- Reference migration for public.env_projects and project-scoped public.env_vars (already applied in Supabase)
create table if not exists public.env_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  position int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.env_projects enable row level security;

create policy "own env_projects" on public.env_projects
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

alter table public.env_vars
  add column if not exists project_id uuid references public.env_projects(id) on delete cascade;

alter table public.env_vars
  drop constraint if exists env_vars_user_id_key_key;

alter table public.env_vars
  add constraint env_vars_project_id_key_key unique (project_id, key);
