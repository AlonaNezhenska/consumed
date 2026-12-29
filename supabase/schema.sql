-- consumed: the online copy of each library.
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to run again: it only creates what's missing.
--
-- Each signed-in person can read and write only their own rows and covers
-- (row level security). The app keeps working on the device without an
-- account; this is only the copy it syncs with.

-- Items: one row per thing in a library. `data` is the item as the app's
-- sync file stores it (checked again by the app when it comes back down).
create table if not exists public.items (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  id         uuid    not null,
  updated_at bigint  not null,
  deleted_at bigint,
  cover_rev  text,
  data       jsonb   not null,
  primary key (user_id, id),
  constraint items_data_size check (pg_column_size(data) < 4000000)
);

-- Groups (collections): one row per group.
create table if not exists public.groups (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  id         text    not null,
  updated_at bigint  not null,
  data       jsonb   not null,
  primary key (user_id, id),
  constraint groups_data_size check (pg_column_size(data) < 3000000)
);

alter table public.items  enable row level security;
alter table public.groups enable row level security;

drop policy if exists "own items"  on public.items;
drop policy if exists "own groups" on public.groups;
create policy "own items"  on public.items  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own groups" on public.groups for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Signed-in people may use the tables; the rules above keep them to their own
-- rows. Newer Supabase projects don't allow this unless it's said here.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.items, public.groups to authenticated;

-- Nobody signed out can see anything.
revoke all on public.items, public.groups from anon;

-- Daily backups: dated copies of the whole library, one folder per person.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('backups', 'backups', false, 52428800, array['application/json'])
on conflict (id) do nothing;

drop policy if exists "own backups read"   on storage.objects;
drop policy if exists "own backups write"  on storage.objects;
drop policy if exists "own backups update" on storage.objects;
drop policy if exists "own backups delete" on storage.objects;
create policy "own backups read"   on storage.objects for select to authenticated
  using (bucket_id = 'backups' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own backups write"  on storage.objects for insert to authenticated
  with check (bucket_id = 'backups' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own backups update" on storage.objects for update to authenticated
  using (bucket_id = 'backups' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own backups delete" on storage.objects for delete to authenticated
  using (bucket_id = 'backups' and (storage.foldername(name))[1] = auth.uid()::text);

-- Covers: a private bucket, one folder per person (<user id>/<item id>).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers', 'covers', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "own covers read"   on storage.objects;
drop policy if exists "own covers write"  on storage.objects;
drop policy if exists "own covers update" on storage.objects;
drop policy if exists "own covers delete" on storage.objects;
create policy "own covers read"   on storage.objects for select to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own covers write"  on storage.objects for insert to authenticated
  with check (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own covers update" on storage.objects for update to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own covers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);
