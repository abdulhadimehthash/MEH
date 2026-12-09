create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table public.document_photos (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  storage_path text not null,
  thumb_path text,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table public.passwords (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category text not null check (category in ('personal','work','friends','ventures')),
  title text not null,
  username text not null,
  password text not null,
  created_at timestamptz not null default now()
);

alter table public.documents enable row level security;
alter table public.document_photos enable row level security;
alter table public.passwords enable row level security;

create policy "own documents" on public.documents for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own photos" on public.document_photos for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own passwords" on public.passwords for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- max 5 photos per document, enforced in the database
create or replace function public.enforce_max_5_photos() returns trigger as $$
begin
  if (select count(*) from public.document_photos where document_id = new.document_id) >= 5 then
    raise exception 'A document can have at most 5 photos';
  end if;
  return new;
end;
$$ language plpgsql;

create trigger max_5_photos before insert on public.document_photos
for each row execute function public.enforce_max_5_photos();

-- private storage bucket
insert into storage.buckets (id, name, public) values ('documents', 'documents', false)
on conflict (id) do nothing;

create policy "own files read" on storage.objects for select
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files insert" on storage.objects for insert
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files delete" on storage.objects for delete
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
